"use client";

import { passwordFits, passwordTooLong } from "@/lib/password";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { authApi } from "@/lib/endpoints";
import { useAuthStore } from "@/lib/store";
import { apiError } from "@/lib/bank";

const fieldClass =
  "mt-1.5 w-full rounded-xl border border-border-subtle bg-surface px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40";

/** Смена пароля в профиле. После смены другие устройства выходят из аккаунта */
export function ChangePasswordCard() {
  const setSession = useAuthStore((s) => s.setSession);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [done, setDone] = useState(false);
  const mismatch = repeat.length > 0 && next !== repeat;

  const change = useMutation({
    mutationFn: () => authApi.changePassword({ currentPassword: current, newPassword: next }),
    onSuccess: (session) => {
      setSession(session);
      setCurrent("");
      setNext("");
      setRepeat("");
      setDone(true);
    },
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (current && repeat && !mismatch && next.length >= 8 && passwordFits(next)) change.mutate();
      }}
      className="sheet space-y-4 p-6"
    >
      <div>
        <h3 className="text-sm font-semibold">Пароль</h3>
        <p className="mt-1 text-sm text-text-muted">
          После смены на остальных устройствах нужно будет войти заново.
        </p>
      </div>
      <label className="block">
        <span className="text-sm font-medium text-foreground/80">Текущий пароль</span>
        <input
          type="password"
          autoComplete="current-password" required
          value={current}
          onChange={(e) => {
            setCurrent(e.target.value);
            setDone(false);
          }}
          className={fieldClass}
        />
      </label>
      <label className="block">
        <span className="text-sm font-medium text-foreground/80">Новый пароль</span>
        <input
          type="password"
          autoComplete="new-password"
          minLength={8}
          maxLength={72}
          value={next}
          onChange={(e) => setNext(e.target.value)}
          className={fieldClass}
        />
      </label>
      <label className="block">
        <span className="text-sm font-medium text-foreground/80">Новый пароль ещё раз</span>
        <input
          type="password"
          autoComplete="new-password" required
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
          className={fieldClass}
        />
      </label>
      {!passwordFits(next) && <p className="text-sm text-danger">{passwordTooLong}</p>}
      {mismatch && <p className="text-sm text-danger">Пароли не совпадают</p>}
      {next.length > 0 && next.length < 8 && (
        <p className="text-sm text-text-muted">Не короче 8 символов</p>
      )}
      {change.isError && <p className="text-sm text-danger">{apiError(change.error, "Не получилось сменить пароль")}</p>}
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={change.isPending || !current || next.length < 8 || mismatch || !repeat}
          className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-dark disabled:opacity-60"
        >
          {change.isPending ? "Меняем…" : "Сменить пароль"}
        </button>
        {done && <span className="text-sm font-medium text-mint">Пароль изменён ✓</span>}
      </div>
    </form>
  );
}
