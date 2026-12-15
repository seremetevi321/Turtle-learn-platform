import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { useAuthStore } from "./store";

export const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000",
});

api.interceptors.request.use((config) => {
  const { accessToken: token, user } = useAuthStore.getState();
  const request = config as InternalAxiosRequestConfig & { _owner?: string | null };
  if ("_owner" in request && request._owner !== (user?.id ?? null)) {
    throw new axios.CanceledError("Аккаунт изменился");
  }
  request._owner = user?.id ?? null;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

/**
 * Access-токен живёт 15 минут. Чтобы пользователя не выбрасывало на логин
 * посреди работы, при первом 401 пробуем обменять refresh-токен на новую пару
 * и повторяем исходный запрос.
 *
 * Параллельные запросы, упавшие одновременно, не должны дёргать /auth/refresh
 * каждый: первый запускает обновление, остальные ждут его результата.
 */
const refreshing = new Map<string, Promise<string | null>>();

/**
 * Свежий access-токен с защитой от параллельных обновлений: все, кто
 * попросил токен одновременно, ждут один и тот же запрос к /auth/refresh.
 * Нужен и HTTP-клиенту, и сокету чата — поэтому экспортируется.
 */
export function ensureFreshToken(): Promise<string | null> {
  const key = useAuthStore.getState().refreshToken;
  if (!key) return Promise.resolve(null);
  const existing = refreshing.get(key);
  if (existing) return existing;
  const promise = refreshAccessToken().finally(() => refreshing.delete(key));
  refreshing.set(key, promise);
  return promise;
}

async function refreshAccessToken(): Promise<string | null> {
  const { refreshToken, setSession, logout, user } = useAuthStore.getState();
  if (!refreshToken) {
    logout();
    return null;
  }

  try {
    // Отдельный клиент: иначе сработает тот же интерцептор и получится рекурсия
    const res = await axios.post<{
      accessToken: string;
      refreshToken: string;
      user: { id: string; role: "TEACHER" | "STUDENT" | "PARENT" | "ADMIN"; email: string | null };
    }>(`${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"}/auth/refresh`, {
      refreshToken,
    });
    const now = useAuthStore.getState();
    if (now.refreshToken !== refreshToken) return now.user?.id === user?.id ? now.accessToken : null;
    setSession(res.data);
    return res.data.accessToken;
  } catch (error) {
    // Сеть пропала — это не повод выкидывать из аккаунта; выходим только
    // если сервер явно сказал, что сессия недействительна
    if (
      (error as AxiosError).response?.status === 401 &&
      useAuthStore.getState().refreshToken === refreshToken
    )
      logout();
    return null;
  }
}

/**
 * Выход: сервер гасит refresh-токен этой сессии, и украденная копия
 * перестаёт работать сразу, а не через неделю. Локально чистим в любом случае.
 */
export async function signOut() {
  const { refreshToken, logout } = useAuthStore.getState();
  logout();
  if (refreshToken) {
    await axios
      .post(
        `${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"}/auth/logout`,
        {
          refreshToken,
        },
        { timeout: 5000 },
      )
      .catch(() => undefined);
  }
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as InternalAxiosRequestConfig & {
      _retried?: boolean;
      _owner?: string | null;
    };

    const isAuthCall = original?.url?.includes("/auth/") && original?.url !== "/auth/me";
    if (error.response?.status !== 401 || !original || original._retried || isAuthCall) {
      return Promise.reject(error);
    }

    original._retried = true;

    const current = useAuthStore.getState();
    if (!original._owner || original._owner !== current.user?.id) return Promise.reject(error);
    const newToken =
      current.accessToken && original.headers.Authorization !== `Bearer ${current.accessToken}`
        ? current.accessToken
        : await ensureFreshToken();

    if (!newToken) {
      return Promise.reject(error);
    }

    original.headers.Authorization = `Bearer ${newToken}`;
    return api(original);
  },
);
