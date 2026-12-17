"use client";
import { useEffect, useRef, useState, type SetStateAction } from "react";
import { createPortal } from "react-dom";
import { Eye, Printer, X } from "lucide-react";
import { trainingsApi, type BankScope, type BankTask } from "@/lib/bank";
import { useAuthStore } from "@/lib/store";
import { TaskBody } from "./task-body";

export class VariantShortage extends Error {}
type Request = Parameters<typeof trainingsApi.pick>[0];
type Batch = Awaited<ReturnType<typeof trainingsApi.pick>> & { index: number };
type Level = NonNullable<Request["level"]> | "";
type Plan = Record<number, number>;

export function useVariants(scope: BankScope) {
  const [count, setCount] = useState(1);
  const [selected, setSelected] = useState(0);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [difficulty, setDifficulty] = useState<Level>("");
  const level = scope === "builtin" ? difficulty || undefined : undefined;
  const batch = batches[selected];
  const exclude = batches.flatMap((b) => b.tasks.map((t) => t.id));
  function reset() {
    setBatches([]);
    setSelected(0);
  }
  function setItems(update: SetStateAction<BankTask[] | null>) {
    if (!update) {
      reset();
      return;
    }
    setBatches((all) =>
      all.map((b, i) =>
        i === selected ? { ...b, tasks: (typeof update === "function" ? update(b.tasks) : update) ?? [] } : b,
      ),
    );
  }
  function finish() {
    setBatches((all) => all.filter((_, i) => i !== selected));
    setSelected(0);
    return batches.length > 1;
  }
  async function generate(input: Request) {
    const next: Batch[] = [];
    const used = count === 1 ? (input.exclude?.slice() ?? []) : [];
    for (let i = 0; i < count; i++) {
      const result = await trainingsApi.pick({ ...input, level, exclude: [...used] });
      if (count > 1 && result.shortage.length) {
        const missing = result.shortage.map((s) => "№" + s.number).join(", ");
        throw new VariantShortage(
          `Не хватает разных заданий (${missing}). Уменьшите число вариантов или измените уровень.`,
        );
      }
      used.push(...result.tasks.map((t) => t.id));
      next.push({ ...result, index: i + 1 });
    }
    setSelected(0);
    setBatches(next);
  }
  const controls = (
    <div className="flex flex-wrap gap-3 items-end">
      {scope === "builtin" && (
        <label className="text-sm font-semibold">
          Сложность
          <select
            className="block rounded-xl border border-border-subtle bg-surface p-2 mt-1"
            value={difficulty}
            onChange={(e) => {
              setDifficulty(e.target.value as Level);
              reset();
            }}
          >
            <option value="">Смешанная</option>
            <option value="basic">Базовая</option>
            <option value="advanced">Повышенная</option>
          </select>
        </label>
      )}
      <label className="text-sm font-semibold">
        Варианты
        <select
          className="block rounded-xl border border-border-subtle bg-surface p-2 mt-1"
          value={count}
          onChange={(e) => {
            setCount(Number(e.target.value));
            reset();
          }}
        >
          {[1, 2, 3].map((n) => (
            <option value={n} key={n}>
              {n === 1 ? "Один" : n + " без повторов"}
            </option>
          ))}
        </select>
      </label>
      {count > 1 && <p className="text-xs text-text-muted py-2">Каждый вариант выдаётся отдельно.</p>}
    </div>
  );
  function name(title: string) {
    return count === 1 ? title : title.slice(0, 104) + " · Вариант " + batch?.index;
  }
  function toolbar(title: string, busy: boolean) {
    return (
      batch && (
        <div className="sheet p-3 flex flex-wrap gap-2 items-center">
          {count > 1 &&
            batches.map((b, i) => (
              <button
                type="button"
                className="tab-link"
                key={b.index}
                aria-pressed={i === selected}
                disabled={busy}
                onClick={() => setSelected(i)}
              >
                Вариант {b.index}
              </button>
            ))}
          {!!batch.tasks.length && <Preview title={name(title)} tasks={batch.tasks} />}
        </div>
      )
    );
  }
  return {
    items: batch?.tasks ?? null,
    shortage: batch?.shortage ?? [],
    generate,
    level,
    exclude,
    setItems,
    finish,
    controls,
    toolbar,
    name,
  };
}

export function Preview({ title, tasks }: { title: string; tasks: BankTask[] }) {
  const [mode, setMode] = useState<"student" | "keys" | null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (mode) ref.current?.showModal();
  }, [mode]);
  const paper = mode && (
    <div className="p-5 sm:p-8">
      <h2 className="font-display font-bold text-xl">{title}</h2>
      <p className="my-4 text-sm">
        {mode === "student" ? "Имя ____________________   Дата __________" : "Ответы для преподавателя"}
      </p>
      {tasks.map((t, i) => (
        <article className="py-4 border-t border-border-subtle" key={t.id}>
          <b className="text-sm">
            Задание {i + 1} · №{t.number}
          </b>
          {mode === "keys" ? (
            <p>{t.answer.split("|").join(" или ")}</p>
          ) : (
            <>
              <TaskBody
                condition={t.condition}
                diagram={t.diagram}
                images={t.images}
                attachments={t.attachments}
              />
              <p className="mt-4 text-sm">Ответ _____________________</p>
            </>
          )}
        </article>
      ))}
    </div>
  );
  return (
    <>
      <button className="tool-button text-primary" type="button" onClick={() => setMode("student")}>
        <Eye size={16} />
        Лист ученика
      </button>
      <button className="tool-button" type="button" onClick={() => setMode("keys")}>
        Ключи для учителя
      </button>
      {mode &&
        createPortal(
          <>
            <dialog
              ref={ref}
              onClose={() => setMode(null)}
              aria-label={mode === "keys" ? "Ключи" : "Лист ученика"}
              className="paper-export sheet text-inherit w-[96vw] max-w-3xl mx-auto my-auto max-h-[92dvh] backdrop:bg-black/50"
            >
              <div className="sticky top-0 z-10 bg-surface border-b border-border-subtle p-3 flex justify-between">
                <button className="quick-action" type="button" onClick={() => window.print()}>
                  <Printer size={16} />
                  Печать / Сохранить PDF
                </button>
                <button
                  type="button"
                  aria-label="Закрыть"
                  className="tool-button"
                  onClick={() => ref.current?.close()}
                >
                  <X size={18} />
                </button>
              </div>
              {paper}
            </dialog>
            <div className="paper-print">{paper}</div>
          </>,
          document.body,
        )}
    </>
  );
}

export function PlanTemplates({
  exam,
  scope,
  plan,
  apply,
}: {
  exam: string;
  scope: BankScope;
  plan: Plan;
  apply: (entries: [number, number][]) => void;
}) {
  const uid = useAuthStore((s) => s.user?.id);
  const storage = "tl-plan-v1-" + uid + "-" + exam + "-" + scope;
  const [status, setStatus] = useState("");
  const [list, setList] = useState<Plan[]>(() => {
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(storage) ?? "[]");
      return Array.isArray(parsed)
        ? parsed
            .filter(
              (p) =>
                p &&
                typeof p === "object" &&
                Object.entries(p).every(
                  ([n, v]) =>
                    /^([1-9]|[1-3]\d|40)$/.test(n) &&
                    typeof v === "number" &&
                    Number.isInteger(v) &&
                    v > 0 &&
                    v <= 20,
                ),
            )
            .slice(0, 8)
        : [];
    } catch {
      return [];
    }
  });
  function store(next: Plan[]) {
    try {
      localStorage.setItem(storage, JSON.stringify(next));
      setList(next);
      setStatus("Шаблоны обновлены на этом устройстве");
    } catch {
      setStatus("Не удалось сохранить в браузере");
    }
  }
  const current = Object.fromEntries(Object.entries(plan).filter(([, v]) => v > 0));
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold py-2">Мои шаблоны · {list.length}</summary>
      <p className="text-text-muted">
        На этом устройстве сохраняются только номера и количество задач. До 8 шаблонов на источник и экзамен.
      </p>
      <button
        type="button"
        className="tool-button text-primary"
        disabled={
          !Object.keys(current).length ||
          list.length >= 8 ||
          list.some((p) => JSON.stringify(current) === JSON.stringify(p))
        }
        onClick={() => store([current, ...list])}
      >
        Сохранить текущий план
      </button>
      {list.map((p, i) => (
        <div className="flex gap-2 justify-between items-center py-1" key={i}>
          <button
            type="button"
            className="text-left text-primary py-2"
            onClick={() => apply(Object.entries(p).map(([k, v]) => [Number(k), v]))}
          >
            {Object.entries(p)
              .map(([k, v]) => "№" + k + " × " + v)
              .join(", ")}
          </button>
          <button
            type="button"
            className="tool-button"
            aria-label="Удалить шаблон"
            onClick={() => store(list.filter((_, j) => i !== j))}
          >
            <X size={15} />
          </button>
        </div>
      ))}
      <span role="status">{status}</span>
    </details>
  );
}
