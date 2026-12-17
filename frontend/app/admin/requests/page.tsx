"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { adminApi, shortDate, monthKey } from "@/lib/admin";
import { PageHeader } from "@/components/page-header";
import { Retry, Failure } from "@/components/feedback";
export default function Requests() {
  const queryClient = useQueryClient();
  const month = monthKey(new Date());
  const {
    data: teachers,
    isLoading,
    isError,
    refetch,
  } = useQuery({ queryKey: ["admin-teachers", month], queryFn: () => adminApi.teachers(month) });
  const approve = useMutation({
    mutationFn: (id: string) => adminApi.approve(id),
    onSuccess: () => {
      for (const key of ["admin-overview", "admin-teachers", "admin-teacher", "admin-search"])
        void queryClient.invalidateQueries({ queryKey: [key] });
    },
  });
  const pending = (teachers ?? []).filter((t) => t.status === "PENDING");
  return (
    <>
      <PageHeader
        title="Заявки репетиторов"
        subtitle="Откройте профиль по имени, чтобы проверить данные перед подтверждением."
      />
      <div className="px-4 md:px-10 pb-10">
        <Failure error={approve.error} />
        {isLoading ? (
          <p>Загружаем…</p>
        ) : isError ? (
          <Retry retry={refetch} />
        ) : !pending.length ? (
          <p className="sheet p-5">Новых заявок нет.</p>
        ) : (
          <section
            className="sheet marked p-5"
            style={{ "--marker-accent": "var(--marker-yellow)" } as React.CSSProperties}
          >
            <h2 className="font-display font-semibold">Ждут подтверждения: {pending.length}</h2>
            <ul className="mt-3 divide-y divide-border-subtle">
              {pending.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <Link href={`/admin/teachers/${t.id}`} className="font-semibold hover:text-primary">
                      {t.fullName}
                    </Link>
                    <p className="text-xs text-text-muted">
                      {t.email}, зарегистрировался {shortDate(t.registeredAt)}
                      {t.subjects.length ? `, ${t.subjects.join(", ")}` : ""}
                    </p>
                  </div>
                  <button
                    onClick={() => approve.mutate(t.id)}
                    disabled={approve.isPending}
                    className="rounded-xl bg-[var(--pen-green)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
                  >
                    Подтвердить
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}
