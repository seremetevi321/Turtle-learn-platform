"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import { adminApi, rub, type PayType, type PricedLink } from "@/lib/admin";
import { apiError } from "@/lib/bank";
import type { TeacherStatus } from "@/lib/types";

export const inputClass =
  "rounded-xl border border-border-subtle bg-surface px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40";

/** Переключатель месяца для отчётов */
export function MonthSwitcher({ cursor, onChange }: { cursor: Date; onChange: (d: Date) => void }) {
  return (
    <div className="flex items-center gap-2">
      <button
        onClick={() => onChange(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
        aria-label="Предыдущий месяц"
        className="grid h-9 w-9 place-items-center rounded-xl border border-border-subtle transition-colors hover:bg-surface-muted"
      >
        <ChevronLeft size={16} />
      </button>
      <span className="min-w-[150px] text-center font-display font-semibold capitalize">
        {cursor.toLocaleDateString("ru-RU", { month: "long", year: "numeric" })}
      </span>
      <button
        onClick={() => onChange(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
        aria-label="Следующий месяц"
        className="grid h-9 w-9 place-items-center rounded-xl border border-border-subtle transition-colors hover:bg-surface-muted"
      >
        <ChevronRight size={16} />
      </button>
    </div>
  );
}

const STATUS: Record<TeacherStatus, { label: string; className: string }> = {
  APPROVED: { label: "работает", className: "bg-[var(--pen-green)]/12 text-mint" },
  PENDING: { label: "ждёт подтверждения", className: "bg-[var(--marker-yellow)]/25 text-warning" },
  DISMISSED: { label: "уволен", className: "bg-surface-muted text-text-muted" },
};

export function TeacherStatusChip({ status }: { status: TeacherStatus }) {
  const s = STATUS[status];
  return <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold ${s.className}`}>{s.label}</span>;
}

/** Баланс ученика: минус — долг, плюс — оплачено вперёд */
export function Balance({ value }: { value: number }) {
  if (value === 0) return <span className="text-text-muted">0 ₽</span>;
  return (
    <span className={`font-semibold tabular-nums ${value < 0 ? "text-danger" : "text-mint"}`}>
      {value < 0 ? `долг ${rub(-value)}` : `аванс ${rub(value)}`}
    </span>
  );
}

/**
 * Цены пары: сколько платит ученик и сколько получает преподаватель —
 * суммой за занятие или процентом от цены.
 */
export function PricingEditor({ link, onSaved }: { link: PricedLink; onSaved: () => void }) {
  const [price, setPrice] = useState(link.pricePerLesson?.toString() ?? "");
  const [type, setType] = useState<PayType>(link.teacherPayType ?? "PERCENT");
  const [value, setValue] = useState(link.teacherPayValue?.toString() ?? "");
  const [saved, setSaved] = useState(false);

  const num = (s: string) => (s.trim() === "" ? null : Number(s));
  const priceNum = num(price);
  const valueNum = num(value);
  const pay =
    valueNum === null ? null : type === "FIXED" ? valueNum : priceNum === null ? null : Math.round((priceNum * valueNum) / 100);
  const changed =
    priceNum !== link.pricePerLesson ||
    valueNum !== link.teacherPayValue ||
    (valueNum !== null && type !== link.teacherPayType);

  const save = useMutation({
    mutationFn: () =>
      adminApi.setPricing(link.linkId, {
        pricePerLesson: priceNum,
        teacherPayType: valueNum === null ? null : type,
        teacherPayValue: valueNum,
      }),
    onSuccess: () => {
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
      onSaved();
    },
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
      className="flex flex-wrap items-center gap-2 text-sm"
    >
      <label className="inline-flex items-center gap-1.5">
        <span className="text-xs text-text-muted">ученик платит</span>
        <input
          type="number"
          min={0}
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder="—"
          className={`${inputClass} w-24`}
        />
        <span className="text-text-muted">₽</span>
      </label>
      <label className="inline-flex items-center gap-1.5">
        <span className="text-xs text-text-muted">репетитору</span>
        <input
          type="number"
          min={0}
          max={type === "PERCENT" ? 100 : undefined}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="—"
          className={`${inputClass} w-20`}
        />
        <select
          value={type}
          onChange={(e) => setType(e.target.value as PayType)}
          aria-label="Как считается оплата репетитору"
          className={`${inputClass} pr-7`}
        >
          <option value="PERCENT">%</option>
          <option value="FIXED">₽</option>
        </select>
      </label>
      <span className="text-xs text-text-muted">
        = {pay === null ? "—" : rub(pay)} за занятие
      </span>
      <button
        type="submit"
        disabled={!changed || save.isPending}
        className="rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-white hover:bg-primary-dark disabled:opacity-40"
      >
        {saved ? "Сохранено" : "Сохранить"}
      </button>
      {save.isError && <span className="w-full text-xs text-danger">{apiError(save.error, "Не удалось сохранить")}</span>}
    </form>
  );
}

/** Записать оплату ученика или выплату репетитору */
export function MoneyForm({
  submitLabel,
  defaultAmount,
  onSubmit,
}: {
  submitLabel: string;
  defaultAmount?: number;
  onSubmit: (data: { amount: number; paidAt?: string; note?: string }) => Promise<unknown>;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const [amount, setAmount] = useState(defaultAmount && defaultAmount > 0 ? String(defaultAmount) : "");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const run = useMutation({
    mutationFn: () =>
      onSubmit({
        amount: Number(amount),
        paidAt: date ? new Date(`${date}T12:00:00`).toISOString() : undefined,
        note: note.trim() || undefined,
      }),
    onSuccess: () => {
      setAmount("");
      setNote("");
    },
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (Number(amount) > 0) run.mutate();
      }}
      className="flex flex-wrap items-center gap-2"
    >
      <input
        type="number"
        min={1}
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        placeholder="Сумма, ₽"
        className={`${inputClass} w-32`}
      />
      <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} aria-label="Дата" />
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={120}
        placeholder="Комментарий (необязательно)"
        className={`${inputClass} min-w-[160px] flex-1`}
      />
      <button
        type="submit"
        disabled={!(Number(amount) > 0) || run.isPending}
        className="rounded-xl bg-[var(--pen-green)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
      >
        {submitLabel}
      </button>
      {run.isError && <span className="w-full text-xs text-danger">{apiError(run.error, "Не удалось сохранить")}</span>}
    </form>
  );
}

/**
 * Сброс пароля: руководитель получает временный пароль и передаёт его
 * человеку. Показывается один раз — повторно его не узнать.
 */
export function ResetPasswordButton({ kind, id, name }: { kind: "teachers" | "students"; id: string; name: string }) {
  const [result, setResult] = useState<{ email: string | null; temporaryPassword: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const reset = useMutation({
    mutationFn: () => adminApi.resetPassword(kind, id),
    onSuccess: setResult,
  });

  if (result) {
    return (
      <div className="rounded-xl border border-border-subtle bg-surface px-4 py-3 text-sm">
        <p className="text-text-muted">
          Новый пароль{result.email ? ` для ${result.email}` : ""}. Передайте его лично — больше он не покажется:
        </p>
        <div className="mt-1.5 flex items-center gap-2">
          <code className="select-all rounded-lg bg-surface-muted px-2.5 py-1 font-mono text-base tracking-wide">
            {result.temporaryPassword}
          </code>
          <button
            onClick={() => {
              navigator.clipboard
                .writeText(result.temporaryPassword)
                .then(() => setCopied(true))
                .catch(() => undefined);
            }}
            className="rounded-lg px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary/10"
          >
            {copied ? "Скопировано" : "Копировать"}
          </button>
        </div>
      </div>
    );
  }
  return (
    <>
      <button
        onClick={() => {
          if (window.confirm(`Сбросить пароль: ${name}? Человек выйдет со всех устройств и войдёт с новым паролем.`))
            reset.mutate();
        }}
        disabled={reset.isPending}
        className="rounded-xl border border-border-subtle px-4 py-2 text-sm font-semibold hover:border-primary/40 hover:text-primary disabled:opacity-60"
      >
        Сбросить пароль
      </button>
      {reset.isError && <span className="text-sm text-danger">{apiError(reset.error, "Не получилось")}</span>}
    </>
  );
}
