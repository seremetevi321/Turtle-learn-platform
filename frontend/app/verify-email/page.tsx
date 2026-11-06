"use client";

import { Suspense, useEffect, useRef } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";
import { AuthCard } from "@/components/auth-card";
import { authApi } from "@/lib/endpoints";
import { useAuthStore } from "@/lib/store";
import { apiError } from "@/lib/bank";

export default function VerifyEmailPage() {
  return (
    <Suspense>
      <VerifyEmail />
    </Suspense>
  );
}

function VerifyEmail() {
  const token = useSearchParams().get("token") ?? "";
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const verify = useMutation({
    mutationFn: () => authApi.verifyEmail(token),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["me"] }),
  });
  // Ссылка одноразовая: второй запрос (например, повторный рендер в режиме
  // разработки) показал бы ошибку, хотя почта уже подтверждена
  const started = useRef(false);
  useEffect(() => {
    if (token && !started.current) {
      started.current = true;
      verify.mutate();
    }
  }, [token, verify]);

  const home = !user
    ? "/login"
    : user.role === "TEACHER"
      ? "/teacher/dashboard"
      : user.role === "ADMIN"
        ? "/admin"
        : "/student/dashboard";

  if (verify.isSuccess) {
    return (
      <AuthCard title="Почта подтверждена">
        <p className="flex items-center gap-2 text-[0.95rem] text-foreground/80">
          <CheckCircle2 size={18} className="text-mint" /> Спасибо! Теперь пароль можно восстановить по почте.
        </p>
        <Link
          href={home}
          className="mt-6 inline-block rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-white hover:bg-primary-dark"
        >
          {user ? "Перейти в кабинет" : "Войти"}
        </Link>
      </AuthCard>
    );
  }
  if (verify.isError || !token) {
    return (
      <AuthCard title="Не получилось подтвердить">
        <p className="text-[0.95rem] text-foreground/80">
          {token ? apiError(verify.error, "Ссылка не сработала") : "Ссылка неполная — откройте её из письма целиком."}
        </p>
        <p className="mt-3 text-sm text-text-muted">
          Новое письмо можно отправить из кабинета — плашка «Подтвердите почту» вверху страницы.
        </p>
        <Link href={home} className="mt-6 inline-block text-sm font-semibold text-primary">
          {user ? "Перейти в кабинет" : "Войти"}
        </Link>
      </AuthCard>
    );
  }
  return (
    <AuthCard title="Подтверждаем почту…">
      <p className="text-sm text-text-muted">Секунду.</p>
    </AuthCard>
  );
}
