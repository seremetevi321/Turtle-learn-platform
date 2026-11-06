"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { MailCheck, X } from "lucide-react";
import { authApi } from "@/lib/endpoints";
import { apiError } from "@/lib/bank";
import type { AuthUser } from "@/lib/types";

const DISMISS_KEY = "tutor-platform-verify-dismissed";

/**
 * Плашка «Подтвердите почту». Показывается, только когда на сайте настроена
 * отправка писем: без неё подтверждать нечем. Закрывается до конца сеанса.
 */
export function EmailVerifyBanner({ me }: { me: AuthUser | null | undefined }) {
  const { data: config } = useQuery({ queryKey: ["auth-config"], queryFn: authApi.config, staleTime: 10 * 60_000 });
  const [hidden, setHidden] = useState(() => {
    try {
      return sessionStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });
  const resend = useMutation({ mutationFn: authApi.resendVerification });

  if (!config?.emailEnabled || !me?.email || me.emailVerified !== false || hidden) return null;

  return (
    <div className="flex items-start gap-3 border-b border-border-subtle bg-[var(--marker-yellow)]/20 px-4 py-2.5 text-sm md:items-center md:px-8">
      <MailCheck size={16} className="mt-0.5 shrink-0 text-warning md:mt-0" />
      {/* на телефоне кнопка уходит под текст, чтобы текст не сжимался в столбик */}
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1 md:flex-row md:flex-wrap md:items-center md:gap-x-3">
        <span className="min-w-0">
          {resend.isSuccess
            ? `Письмо отправлено на ${me.email}. Откройте ссылку из него.`
            : `Подтвердите почту ${me.email} — иначе забытый пароль не восстановить.`}
        </span>
        {!resend.isSuccess && (
          <button
            onClick={() => resend.mutate()}
            disabled={resend.isPending}
            className="font-semibold text-primary hover:underline disabled:opacity-60"
          >
            {resend.isPending ? "Отправляем…" : "Отправить письмо ещё раз"}
          </button>
        )}
        {resend.isError && <span className="text-danger">{apiError(resend.error, "Не получилось")}</span>}
      </div>
      <button
        onClick={() => {
          setHidden(true);
          try {
            sessionStorage.setItem(DISMISS_KEY, "1");
          } catch {
            // приватный режим — плашка просто вернётся при следующем входе
          }
        }}
        aria-label="Скрыть"
        className="-my-1 grid h-7 w-7 shrink-0 place-items-center rounded-lg text-text-muted hover:bg-surface-muted"
      >
        <X size={14} />
      </button>
    </div>
  );
}
