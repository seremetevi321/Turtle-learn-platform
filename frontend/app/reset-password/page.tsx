"use client";

import { passwordFits, passwordTooLong } from "@/lib/password";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { AuthCard } from "@/components/auth-card";
import { Field } from "@/components/field";
import { authApi } from "@/lib/endpoints";
import { useAuthStore } from "@/lib/store";
import { apiError } from "@/lib/bank";

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPassword />
    </Suspense>
  );
}

function ResetPassword() {
  const token = useSearchParams().get("token") ?? "";
  const router = useRouter();
  const setSession = useAuthStore((s) => s.setSession);
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const mismatch = repeat.length > 0 && password !== repeat;

  const reset = useMutation({
    mutationFn: () => authApi.resetPassword(token, password),
    onSuccess: (session) => {
      setSession(session);
      const home =
        session.user.role === "TEACHER" ? "/teacher/dashboard" : session.user.role === "ADMIN" ? "/admin" : "/student/dashboard";
      router.replace(home);
    },
  });

  if (!token) {
    return (
      <AuthCard title="Ссылка неполная">
        <p className="text-[0.95rem] text-foreground/80">
          Откройте ссылку из письма целиком или{" "}
          <Link href="/forgot-password" className="font-semibold text-primary">
            запросите новую
          </Link>
          .
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Новый пароль" subtitle="После смены вы войдёте сразу, а на других устройствах сессии закроются.">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (password.length >= 8 && !mismatch && passwordFits(password)) reset.mutate();
        }}
      >
        <Field
          label="Новый пароль"
          id="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          maxLength={72}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={!passwordFits(password) ? passwordTooLong : password.length > 0 && password.length < 8 ? "Не короче 8 символов" : undefined}
        />
        <Field
          label="Ещё раз"
          id="repeat"
          type="password"
          autoComplete="new-password"
          required
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
          error={mismatch ? "Пароли не совпадают" : undefined}
        />
        {reset.isError && (
          <p className="text-sm text-danger">
            {apiError(reset.error, "Не получилось сменить пароль")}{" "}
            <Link href="/forgot-password" className="font-semibold text-primary">
              Запросить новую ссылку
            </Link>
          </p>
        )}
        <button
          type="submit"
          disabled={reset.isPending || password.length < 8 || mismatch || !repeat}
          className="w-full rounded-xl bg-primary py-3.5 font-semibold text-white transition-colors hover:bg-primary-dark disabled:opacity-60"
        >
          {reset.isPending ? "Сохраняем…" : "Сохранить пароль"}
        </button>
      </form>
    </AuthCard>
  );
}
