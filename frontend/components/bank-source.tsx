"use client";
import { useQuery } from "@tanstack/react-query";
import { bankApi, type BankScope } from "@/lib/bank";
export function BankSource({
  exam,
  scope,
  collection,
  onChange,
}: {
  exam: string;
  scope: BankScope;
  collection: string;
  onChange: (scope: BankScope, id: string) => void;
}) {
  const { data = [] } = useQuery({ queryKey: ["bank-collections"], queryFn: bankApi.collections });
  const items = data.filter((c) => (c.own || c.state === "SHARED") && c.exams.includes(exam));
  return (
    <label className="grid min-w-0 gap-1 text-sm font-semibold">
      Источник заданий
      <select
        className="min-w-0 w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm"
        value={collection ? "set:" + collection : scope}
        onChange={(e) => {
          const value = e.target.value;
          if (value.startsWith("set:")) onChange("all", value.slice(4));
          else onChange(value as BankScope, "");
        }}
      >
        <option value="all">Весь банк</option>
        {!exam.endsWith("_INF") && <option value="builtin">Встроенные · 2027</option>}
        <option value="base">Общий банк</option>
        <option value="own">Только мои</option>
        {items.length > 0 && (
          <optgroup label="Сборники">
            {items.map((c) => (
              <option key={c.id} value={"set:" + c.id}>
                {c.title} · {c.author?.fullName}
              </option>
            ))}
          </optgroup>
        )}
        {collection && !items.some((c) => c.id === collection) && (
          <option disabled value={"set:" + collection}>
            Сборник недоступен
          </option>
        )}
      </select>
    </label>
  );
}
