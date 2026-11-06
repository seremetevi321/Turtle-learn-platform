import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { useAuthStore } from "./store";

export const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000",
});

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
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
let refreshPromise: Promise<string | null> | null = null;

/**
 * Свежий access-токен с защитой от параллельных обновлений: все, кто
 * попросил токен одновременно, ждут один и тот же запрос к /auth/refresh.
 * Нужен и HTTP-клиенту, и сокету чата — поэтому экспортируется.
 */
export function ensureFreshToken(): Promise<string | null> {
  refreshPromise =
    refreshPromise ??
    refreshAccessToken().finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
}

async function refreshAccessToken(): Promise<string | null> {
  const { refreshToken, setSession, logout } = useAuthStore.getState();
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
    setSession(res.data);
    return res.data.accessToken;
  } catch (error) {
    // Сеть пропала — это не повод выкидывать из аккаунта; выходим только
    // если сервер явно сказал, что сессия недействительна
    if ((error as AxiosError).response?.status === 401) logout();
    return null;
  }
}

/**
 * Выход: сервер гасит refresh-токен этой сессии, и украденная копия
 * перестаёт работать сразу, а не через неделю. Локально чистим в любом случае.
 */
export async function signOut() {
  const { refreshToken, logout } = useAuthStore.getState();
  if (refreshToken) {
    await axios
      .post(`${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"}/auth/logout`, {
        refreshToken,
      })
      .catch(() => undefined);
  }
  logout();
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as InternalAxiosRequestConfig & { _retried?: boolean };

    const isAuthCall = original?.url?.includes("/auth/");
    if (error.response?.status !== 401 || !original || original._retried || isAuthCall) {
      return Promise.reject(error);
    }

    original._retried = true;

    const newToken = await ensureFreshToken();

    if (!newToken) {
      return Promise.reject(error);
    }

    original.headers.Authorization = `Bearer ${newToken}`;
    return api(original);
  },
);
