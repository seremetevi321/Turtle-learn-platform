"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AuthCard } from "@/components/auth-card";
import { Field } from "@/components/field";
import { authApi } from "@/lib/endpoints";
import { apiError } from "@/lib/bank";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const { data: config, isLoading } = useQuery({ queryKey: ["auth-config"], queryFn: authApi.config });
  const send = useMutation({ mutationFn: () => authApi.forgotPassword(email.trim()) });

  if (!isLoading && config && !config.emailEnabled) {
    return (
      <AuthCard title="Восстановление пароля">
        <p className="text-[0.95rem] leading-relaxed text-foreground/80">
          Восстановление по почте на сайте пока не подключено. Напишите руководителю центра — он выдаст временный
          пароль, а потом вы смените его в профиле.
        </p>
        <BackToLogin />
      </AuthCard>
    );
  }

  if (send.isSuccess) {
    return (
      <AuthCard title="Проверьте почту">
        <p className="text-[0.95rem] leading-relaxed text-foreground/80">
          Если адрес <b>{email.trim()}</b> зарегистрирован, на него пришло письмо со ссылкой. Ссылка действует час.
          Письма нет несколько минут — загляните в «Спам».
        </p>
        <BackToLogin />
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Восстановление пароля" subtitle="Пришлём на почту ссылку, по которой можно задать новый пароль.">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (email.trim()) send.mutate();
        }}
      >
        <Field
          label="Email"
          id="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        {send.isError && <p className="text-sm text-danger">{apiError(send.error, "Не получилось отправить письмо")}</p>}
        <button
          type="submit"
          disabled={send.isPending || isLoading}
          className="w-full rounded-xl bg-primary py-3.5 font-semibold text-white transition-colors hover:bg-primary-dark disabled:opacity-60"
        >
          {send.isPending ? "Отправляем…" : "Отправить ссылку"}
        </button>
      </form>
      <BackToLogin />
    </AuthCard>
  );
}

function BackToLogin() {
  return (
    <p className="mt-6 text-sm text-text-muted">
      <Link href="/login" className="font-semibold text-primary">
        Вернуться ко входу
      </Link>
    </p>
  );
}
