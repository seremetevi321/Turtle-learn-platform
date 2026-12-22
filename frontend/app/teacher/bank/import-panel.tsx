"use client";
import Image from "next/image";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { FileSpreadsheet, Copy, Download, Check, UploadCloud, ArrowLeft } from "lucide-react";
import { MathText } from "@/components/math-text";
import { ANSWER_TYPES, apiError, bankApi, type Cells, type ExamDef, type ImportReport } from "@/lib/bank";

const field =
  "w-full min-w-0 rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40";
const primary =
  "rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50 hover:bg-primary-dark";
const link =
  "inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline disabled:opacity-50";
const names: Record<string, string> = {
  exam: "Экзамен",
  number: "Номер КИМ",
  condition: "Условие",
  answer: "Ответ",
  answerType: "Тип ответа",
  review: "Что сверить с оригиналом",
  topic: "Тема",
  subtopic: "Подтема",
  difficulty: "Сложность",
  hint: "Подсказка",
  solution: "Решение",
  source: "Источник",
  page: "Страница",
  bookNumber: "Номер в книге",
  year: "Год",
  tags: "Теги",
  prototype: "Прототип",
  blockKey: "Блок",
  context: "Общее условие",
  image: "Картинка",
  files: "Файл",
  id: "ID",
  subject: "Предмет",
  conditionPlain: "Простой текст",
  conditionImage: "Условие картинкой",
};
const tabs = { all: "Все", issue: "Ошибки", similar: "Похожие", skipped: "Пропуски" };
type Filter = keyof typeof tabs;

export function ImportPanel({
  exams,
  defaultExam,
  isAdmin,
  onClose,
  onImported,
}: {
  exams: ExamDef[];
  defaultExam: string;
  isAdmin: boolean;
  onClose: () => void;
  onImported: (id: string, exam: string) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [exam, setExam] = useState(defaultExam);
  const [target, setTarget] = useState<"base" | "own">("own");
  const [report, setReport] = useState<ImportReport | null>(null);
  const [edits, setEdits] = useState<Record<number, Cells>>({});
  const [dirty, setDirty] = useState(false);
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<number | null>(null);
  const [copied, setCopied] = useState("");
  const run = useMutation({
    mutationFn: (dry: boolean) => bankApi.importFile(file!, target, dry, exam, title, edits),
    onSuccess: (r) => {
      setReport(r);
      setDirty(false);
      setPage(0);
      setEditing(null);
      setFilter(r.errors.length ? "issue" : "all");
      window.scrollTo(0, 0);
    },
  });
  async function copyPrompt() {
    try {
      const res = await fetch("/bank-prompt.txt");
      if (!res.ok) throw Error();
      await navigator.clipboard.writeText(await res.text());
      setCopied("Промпт скопирован");
    } catch {
      setCopied("Скачайте промпт по ссылке рядом");
    }
  }
  function change(i: number, key: string, v: string) {
    setEdits((prev) => ({ ...prev, [i]: { ...prev[i], [key]: v } }));
    setDirty(true);
  }
  function choose(next: File | null) {
    setFile(next);
    setTitle(next?.name.replace(/\.(xlsx|zip)$/i, "").slice(0, 120) ?? "");
    setEdits({});
    setReport(null);
    setDirty(false);
    run.reset();
  }
  const rows = report?.rows ?? [];
  const matches = rows
    .map((r, i) => ({ ...r, i }))
    .filter((r) => filter === "all" || (filter === "skipped" ? r.excluded || r.duplicate : r[filter]));
  const start = page * 10;
  const examTitle = (code: string) => exams.find((e) => e.code === code)?.title || code;
  if (report && !report.dryRun)
    return (
      <section className="sheet space-y-4 p-5">
        <Check className="text-primary" />
        <h2 className="font-display text-xl font-bold break-words">{title}</h2>
        <p>
          Добавлено заданий — {report.created}. Пропущено — {report.skipped}.
        </p>
        <p className="text-sm text-text-muted">
          {target === "own"
            ? "Сборник виден только вам. Предложить его коллегам можно во вкладке «Сборники»."
            : "Сборник доступен всем преподавателям."}
        </p>
        <div className="flex flex-wrap gap-4">
          <button className={primary} onClick={() => onImported(report.collectionId!, exam)}>
            Открыть сборник
          </button>
          <button className={link} onClick={() => choose(null)}>
            Загрузить ещё
          </button>
        </div>
      </section>
    );
  return (
    <fieldset disabled={run.isPending} className="min-w-0 space-y-4">
      <button
        className={link}
        onClick={() => {
          if (!dirty || confirm("Закрыть без сохранения исправлений?")) onClose();
        }}
      >
        <ArrowLeft size={16} />К заданиям
      </button>
      {!report && (
        <section className="sheet space-y-5 p-4 sm:p-6">
          <div className="flex gap-3">
            <FileSpreadsheet className="shrink-0 text-primary" />
            <div>
              <h2 className="font-display text-lg font-bold">Импорт из Excel</h2>
              <p className="mt-1 text-sm text-text-muted">
                Заполните лист «Задания» или приложите шаблон и ваш PDF к чату с нейросетью. Здесь вы сможете
                проверить и исправить результат.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-3 rounded-xl bg-surface-muted p-4">
            <a href="/bank-template.xlsx" download className={link}>
              <Download size={15} />
              Шаблон Excel
            </a>
            <button onClick={copyPrompt} className={link}>
              <Copy size={15} />
              {copied || "Копировать промпт"}
            </button>
            <a className={link} href="/bank-prompt.txt" download>
              Скачать промпт
            </a>
          </div>
          <label
            className="relative flex min-w-0 cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-primary/30 px-4 py-7 text-center hover:bg-surface-muted focus-within:ring-2 focus-within:ring-primary"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (!run.isPending) choose(e.dataTransfer.files[0] ?? null);
            }}
          >
            <UploadCloud className="text-primary" />
            <strong className="max-w-full break-all">{file?.name || "Выбрать или перетащить файл"}</strong>
            <span className="text-sm text-text-muted">
              XLSX или ZIP с таблицей и рисунками. До 100 МБ и 5 000 строк.
            </span>
            <input
              aria-label="Таблица или архив"
              className="sr-only"
              type="file"
              accept=".xlsx,.zip"
              onChange={(e) => choose(e.target.files?.[0] ?? null)}
            />
          </label>
          {file && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-semibold">
                Название сборника
                <input
                  className={field}
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold">
                Экзамен для пустых ячеек
                <select className={field} value={exam} onChange={(e) => setExam(e.target.value)}>
                  {exams.map((e) => (
                    <option key={e.code} value={e.code}>
                      {e.title}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {isAdmin && (
            <div className="flex flex-wrap gap-4 text-sm">
              <label>
                <input type="radio" checked={target === "own"} onChange={() => setTarget("own")} /> Только мне
              </label>
              <label>
                <input type="radio" checked={target === "base"} onChange={() => setTarget("base")} /> Сразу в
                общий банк
              </label>
            </div>
          )}
          <button
            className={primary}
            disabled={!file || !title.trim() || file.size > 100 * 1024 * 1024}
            onClick={() => run.mutate(true)}
          >
            {run.isPending ? "Проверяем…" : "Проверить таблицу"}
          </button>
          {file && file.size > 100 * 1024 * 1024 && (
            <p className="text-danger">Размер файла превышает 100 МБ.</p>
          )}
        </section>
      )}
      {run.isError && (
        <p role="alert" className="text-sm text-danger">
          {apiError(run.error, "Не удалось обработать файл. Проверьте формат XLSX или ZIP.")}
        </p>
      )}
      {report && (
        <>
          <section className="sheet space-y-3 p-4 sm:p-5">
            <h2 className="break-words font-display text-lg font-bold">{title}</h2>
            <p className="text-sm">
              {target === "own" ? "Личный банк" : "Общий банк"} · К добавлению {report.created} · С ошибками{" "}
              {report.errors.length} · Пропущено {report.skipped}
            </p>
            <p className="text-sm text-text-muted">
              {dirty
                ? "Есть изменения. Проверьте таблицу ещё раз."
                : report.errors.length
                  ? "Исправьте или исключите отмеченные строки."
                  : !rows.length
                    ? "На листе «Задания» нет данных. Лист «Примеры» не загружается."
                    : "Сверьте ответы с оригиналом. Сайт проверил формат ответов и запись формул."}
            </p>
            <div className="flex flex-wrap gap-3">
              {dirty ? (
                <button className={primary} onClick={() => run.mutate(true)}>
                  Проверить ещё раз
                </button>
              ) : (
                <button
                  className={primary}
                  disabled={!!report.errors.length || !report.created}
                  onClick={() => run.mutate(false)}
                >
                  {target === "own" ? "Добавить в личный банк" : "Опубликовать для команды"} ({report.created}
                  )
                </button>
              )}
              <button
                className={link}
                onClick={() => {
                  setReport(null);
                  run.reset();
                }}
              >
                К файлу и настройкам
              </button>
            </div>
            {run.isPending && <p role="status">Обрабатываем таблицу…</p>}
          </section>
          <div className="flex flex-wrap gap-1">
            {(Object.keys(tabs) as Filter[]).map((t) => (
              <button
                key={t}
                aria-pressed={filter === t}
                className={
                  "rounded-xl px-3 py-2 text-sm font-semibold " +
                  (filter === t ? "bg-primary text-white" : "bg-surface text-text-muted")
                }
                onClick={() => {
                  setFilter(t);
                  setPage(0);
                }}
              >
                {tabs[t]}
              </button>
            ))}
          </div>
          {!matches.length && rows.length > 0 && <p className="text-sm text-text-muted">Здесь нет строк.</p>}
          {matches.slice(start, start + 10).map(({ i, ...r }) => {
            const c = { ...r.cells, ...edits[i] };
            const skip = c.exclude === "1";
            return (
              <article className="sheet min-w-0 space-y-3 break-words p-4 text-sm" key={i}>
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-primary">
                    {r.sheet} · стр. {r.row}
                  </strong>
                  <span>
                    {examTitle(c.exam)} №{c.number}
                  </span>
                  <span className="text-text-muted">
                    {skip
                      ? "Исключено"
                      : r.duplicate
                        ? "Дубль"
                        : r.similar
                          ? "Похожее условие с другими числами"
                          : ""}
                  </span>
                </div>
                {r.issue && !skip && <p className="text-danger">{r.issue}</p>}
                <MathText text={[c.context, c.condition || c.conditionPlain].filter(Boolean).join("\n")} />
                {r.thumbnails.map((src, j) => (
                  <Image
                    width={540}
                    height={240}
                    unoptimized
                    key={j}
                    className="max-h-60 w-auto max-w-full object-contain rounded-xl"
                    src={src}
                    alt={"Рисунок " + (j + 1)}
                  />
                ))}
                {!!(r.imageCount || r.fileCount) && (
                  <p>
                    Рисунков {r.imageCount}, файлов {r.fileCount}.{" "}
                    {r.imageCount > r.thumbnails.length
                      ? "Часть рисунков доступна только в исходном файле."
                      : ""}
                  </p>
                )}
                <p>
                  Ответ <strong>{c.answer || "—"}</strong> ·{" "}
                  {ANSWER_TYPES.find((t) => t.value === c.answerType)?.label || c.answerType}{" "}
                  {c.topic && " · " + c.topic}
                </p>
                {c.solution && (
                  <details>
                    <summary className="cursor-pointer text-primary">Решение</summary>
                    <MathText text={c.solution} />
                  </details>
                )}
                <div className="flex flex-wrap gap-4">
                  <button className={link} onClick={() => setEditing(editing === i ? null : i)}>
                    {editing === i ? "Свернуть" : "Исправить"}
                  </button>
                  <button className={link} onClick={() => change(i, "exclude", skip ? "0" : "1")}>
                    {skip ? "Вернуть строку" : "Исключить строку"}
                  </button>
                  {c.review && (
                    <button className={link} onClick={() => change(i, "review", "")}>
                      Сверено с оригиналом
                    </button>
                  )}
                </div>
                {editing === i && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {Object.keys(names)
                      .filter((k) => !["conditionPlain", "conditionImage"].includes(k) || c[k])
                      .map((k) => {
                        const wide = ["condition", "solution", "context", "hint"].includes(k);
                        const choices =
                          k === "exam"
                            ? exams.map((e) => [e.code, e.title])
                            : k === "answerType"
                              ? ANSWER_TYPES.map((t) => [t.value, t.label])
                              : null;
                        const props = { className: field, value: c[k] ?? "" };
                        return (
                          <label
                            key={k}
                            className={
                              "grid min-w-0 gap-1 text-xs font-semibold " + (wide ? "sm:col-span-2" : "")
                            }
                          >
                            {names[k]}
                            {choices ? (
                              <select {...props} onChange={(e) => change(i, k, e.target.value)}>
                                <option value="">Автоматически</option>
                                {choices.map(([v, label]) => (
                                  <option value={v} key={v}>
                                    {label}
                                  </option>
                                ))}
                              </select>
                            ) : wide ? (
                              <textarea {...props} rows={3} onChange={(e) => change(i, k, e.target.value)} />
                            ) : (
                              <input {...props} onChange={(e) => change(i, k, e.target.value)} />
                            )}
                          </label>
                        );
                      })}
                  </div>
                )}
              </article>
            );
          })}
          {matches.length > 10 && (
            <div className="flex items-center justify-center gap-3">
              <button
                className={link}
                disabled={!page}
                onClick={() => {
                  setPage(page - 1);
                  window.scrollTo(0, 0);
                }}
              >
                Назад
              </button>
              {page + 1} из {Math.ceil(matches.length / 10)}
              <button
                className={link}
                disabled={start + 10 >= matches.length}
                onClick={() => {
                  setPage(page + 1);
                  window.scrollTo(0, 0);
                }}
              >
                Дальше
              </button>
            </div>
          )}
          {dirty && (
            <button
              className={primary}
              onClick={() => {
                window.scrollTo(0, 0);
                run.mutate(true);
              }}
            >
              Проверить исправления
            </button>
          )}
        </>
      )}
    </fieldset>
  );
}
