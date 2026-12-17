"use client";
import { useQueryClient, useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import Link from "next/link";
import { Copy, Check, Plus, Trash2 } from "lucide-react";
import { invitesApi } from "@/lib/endpoints";
import { Failure } from "@/components/feedback";
import { PageHeader } from "@/components/page-header";
export default function Page() {
  return (
    <>
      <PageHeader
        title="Приглашения"
        action={
          <Link className="text-sm text-primary font-semibold" href="/teacher/students">
            Мои ученики →
          </Link>
        }
      />
      <div className="px-4 md:px-10 pb-10">
        <InviteCard />
      </div>
    </>
  );
}
function InviteCard() {
  const queryClient = useQueryClient();
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const { data: invites } = useQuery({ queryKey: ["invites"], queryFn: invitesApi.list });

  const create = useMutation({
    mutationFn: invitesApi.create,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["invites"] }),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => invitesApi.revoke(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["invites"] }),
  });

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 1500);
    } catch {
      // буфер может быть недоступен (например, без https) — код всё равно виден на экране
    }
  }

  return (
    <div className="sheet p-5 max-w-2xl">
      <Failure error={create.error ?? revoke.error} />
      <h3 className="font-display font-semibold">Пригласить ученика</h3>
      <p className="mt-1 text-sm text-text-muted">
        Выдайте код и продиктуйте его ученику — он введёт код у себя в кабинете, и вы появитесь друг у друга.
        Код действует 14 дней и срабатывает один раз.
      </p>

      <button
        onClick={() => create.mutate()}
        disabled={create.isPending}
        className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60 transition-colors"
      >
        <Plus size={16} />
        {create.isPending ? "Создаём…" : "Создать код"}
      </button>

      {invites && invites.length > 0 && (
        <ul className="mt-4 space-y-2">
          {invites.map((invite) => (
            <li key={invite.id} className="flex items-center gap-3 rounded-xl bg-surface-muted px-3 py-2.5">
              <code className="font-display text-lg font-bold tracking-[0.2em]">{invite.code}</code>
              <span className="text-xs text-text-muted">
                до {new Date(invite.expiresAt).toLocaleDateString("ru-RU")}
              </span>
              <div className="flex-1" />
              <button
                onClick={() => copy(invite.code)}
                aria-label="Скопировать код"
                className="grid h-8 w-8 place-items-center rounded-lg text-text-muted hover:bg-surface hover:text-primary transition-colors"
              >
                {copiedCode === invite.code ? <Check size={15} /> : <Copy size={15} />}
              </button>
              <button
                onClick={() => revoke.mutate(invite.id)}
                aria-label="Отозвать код"
                className="grid h-8 w-8 place-items-center rounded-lg text-text-muted hover:bg-surface hover:text-danger transition-colors"
              >
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
