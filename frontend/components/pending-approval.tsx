"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Turtle } from "@/components/turtle";
import { Logo } from "@/components/logo";
import { signOut } from "@/lib/api";

/** Преподаватель зарегистрировался, руководитель ещё не подтвердил */
export function PendingApproval({ dismissed = false }: { dismissed?: boolean }) {
  const router = useRouter();
  return (
    <div className="paper-grid flex min-h-screen flex-1 flex-col items-center justify-center px-6 text-center">
      <Logo height={54} />
      <div className="sheet mt-8 max-w-md p-8">
        <div className="flex justify-center">
          <Turtle pose={dismissed ? "shell" : "sleep"} size={96} />
        </div>
        <h1 className="mt-4 font-display text-2xl font-extrabold">
          {dismissed ? "Доступ закрыт" : "Аккаунт ждёт подтверждения"}
        </h1>
        <p className="mt-2 text-sm text-text-muted">
          {dismissed
            ? "Если это ошибка, свяжитесь с руководителем."
            : "Руководитель проверит заявку и откроет доступ. Страница обновится сама — можно не перезагружать."}
        </p>
        <button
          type="button"
          onClick={() => void signOut().then(() => router.replace("/login"))}
          className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-text-muted hover:text-danger"
        >
          <LogOut size={15} /> Выйти
        </button>
      </div>
    </div>
  );
}
