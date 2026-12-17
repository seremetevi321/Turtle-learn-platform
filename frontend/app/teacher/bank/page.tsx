"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronDown,
  Download,
  FileSpreadsheet,
  ImagePlus,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { ExamChoice, useExams } from "@/components/exam-select";
import { MathText } from "@/components/math-text";
import { TaskBody } from "@/components/task-body";
import {
  ANSWER_TYPES,
  apiError,
  taskCount,
  bankApi,
  type AnswerType,
  type BankScope,
  type BankTask,
  type ExamDef,
  type ImportReport,
} from "@/lib/bank";
import { resolveFileUrl, uploadFile } from "@/lib/uploads";

const SCOPES: { value: BankScope; label: string }[] = [
  { value: "all", label: "Все задания" },
  { value: "builtin", label: "Встроенные" },
  { value: "base", label: "Базовый банк" },
  { value: "own", label: "Мои" },
];

const inputClass =
  "w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40";

export default function TeacherBankPage() {
  const queryClient = useQueryClient();
  const { data: exams } = useExams();
  const { data: me } = useQuery({ queryKey: ["bank-me"], queryFn: bankApi.me });
  const [examCode, setExamCode] = useState("EGE_MATH_PROFILE");
  const [number, setNumber] = useState<number | null>(null);
  const [scope, setScope] = useState<BankScope>("all");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [panel, setPanel] = useState<"none" | "create" | "import">("none");
  const [editing, setEditing] = useState<BankTask | null>(null);

  const exam = exams?.find((e) => e.code === examCode);

  // Поиск — после паузы в наборе, а не на каждую букву
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(search.trim());
      setPage(0);
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const { data: counts } = useQuery({
    queryKey: ["bank-counts", examCode],
    queryFn: () => bankApi.counts(examCode),
  });
  const { data: list, isLoading } = useQuery({
    enabled: panel === "none" && !editing,
    queryKey: ["bank-list", examCode, number, scope, query, page],
    queryFn: () =>
      bankApi.list({
        examCode,
        number: number ?? undefined,
        scope,
        q: query || undefined,
        skip: page * 30,
      }),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["bank-list"] });
    void queryClient.invalidateQueries({ queryKey: ["bank-counts"] });
  };

  const remove = useMutation({
    mutationFn: (id: string) => bankApi.remove(id),
    onSuccess: refresh,
  });

  const countFor = (n: number) => counts?.find((c) => c.number === n);
  const pages = list ? Math.ceil(list.total / list.pageSize) : 0;

  return (
    <div>
      <PageHeader
        title="Банк заданий"
        subtitle="Здесь можно найти задачу или добавить свою."
        action={
          <div className="flex gap-2">
            <button
              onClick={() => {
                setEditing(null);
                setPanel(panel === "import" ? "none" : "import");
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle px-4 py-2.5 text-sm font-semibold hover:border-primary/40 hover:text-primary transition-colors"
            >
              <FileSpreadsheet size={16} /> Импорт из Excel
            </button>
            <button
              onClick={() => {
                setEditing(null);
                setPanel(panel === "create" ? "none" : "create");
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark transition-colors"
            >
              <Plus size={16} /> Новое задание
            </button>
          </div>
        }
      />

      <div className="space-y-5 px-6 pb-10 md:px-10">
        {panel === "import" && (
          <ImportPanel
            exams={exams ?? []}
            defaultExam={examCode}
            isAdmin={!!me?.isBankAdmin}
            onClose={() => setPanel("none")}
            onImported={refresh}
          />
        )}

        {(panel === "create" || editing) && exams && (
          <TaskEditor
            key={editing?.id ?? "new"}
            exams={exams}
            initial={editing}
            defaultExam={examCode}
            defaultNumber={number}
            isAdmin={!!me?.isBankAdmin}
            onClose={() => {
              setEditing(null);
              setPanel("none");
            }}
            onSaved={() => {
              refresh();
              setEditing(null);
              setPanel("none");
            }}
          />
        )}

        {panel === "none" && !editing && (
          <>
            <section className="sheet space-y-4 p-5">
              <div className="grid gap-3 sm:grid-cols-2">
                {exams && (
                  <ExamChoice
                    exams={exams}
                    value={examCode}
                    onChange={(code) => {
                      setExamCode(code);
                      if (code.endsWith("_INF") && scope === "builtin") setScope("all");
                      setNumber(null);
                      setPage(0);
                    }}
                  />
                )}

                {exam && (
                  <label className="grid gap-2 font-semibold text-sm">
                    Номер и тема
                    <select
                      aria-label="Номер и тема"
                      className={inputClass}
                      value={number ?? ""}
                      onChange={(e) => {
                        setNumber(e.target.value ? Number(e.target.value) : null);
                        setPage(0);
                      }}
                    >
                      <option value="">
                        Все номера · {counts?.reduce((sum, c) => sum + taskCount(c, scope), 0) ?? 0}
                      </option>
                      {exam.numbers.map((n) => {
                        const c = countFor(n.number);
                        return (
                          <option value={n.number} key={n.number}>
                            №{n.number} · {n.topic ?? "Задание"} · {taskCount(c, scope)}
                            {scope === "all" && c?.own ? " · мои " + c.own : ""}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div
                  className="flex flex-wrap gap-1 rounded-xl bg-surface-muted p-1"
                  role="group"
                  aria-label="Какие задания"
                >
                  {SCOPES.filter((s) => s.value !== "builtin" || exam?.subject === "Математика").map((s) => (
                    <button
                      key={s.value}
                      type="button"
                      aria-pressed={scope === s.value}
                      onClick={() => {
                        setScope(s.value);
                        setPage(0);
                      }}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                        scope === s.value
                          ? "bg-surface text-primary shadow-sm"
                          : "text-text-muted hover:text-foreground"
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
                <label className="relative min-w-0 w-full lg:flex-1">
                  <Search
                    size={15}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
                  />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Поиск по условию, теме, источнику"
                    className={`${inputClass} pl-9`}
                  />
                </label>
              </div>
            </section>

            <p className="text-sm text-text-muted">
              {list ? `Найдено заданий: ${list.total}` : " "}
              {number !== null && exam?.numbers.find((n) => n.number === number)?.topic
                ? `. №${number} — ${exam.numbers.find((n) => n.number === number)?.topic}`
                : ""}
            </p>

            {isLoading && <p className="text-sm text-text-muted">Загружаем…</p>}

            <div className="space-y-4">
              {list?.items.map((task) => (
                <BankTaskCard
                  key={task.id}
                  task={task}
                  canEdit={task.own || (!!me?.isBankAdmin && task.ownerTeacherId === null)}
                  onEdit={() => {
                    setPanel("none");
                    setEditing(task);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  onDelete={() => {
                    if (
                      window.confirm("Удалить задание из банка? В уже выданных тренировках оно останется.")
                    ) {
                      remove.mutate(task.id);
                    }
                  }}
                />
              ))}
            </div>

            {list && list.total === 0 && !isLoading && (
              <div className="sheet p-8 text-center text-sm text-text-muted">
                {query
                  ? "По этому запросу ничего нет."
                  : "Здесь пока пусто. Добавьте задание вручную или загрузите таблицу из Excel."}
              </div>
            )}

            {pages > 1 && (
              <div className="flex items-center justify-center gap-3 text-sm">
                <button
                  disabled={page === 0}
                  onClick={() => setPage(page - 1)}
                  className="rounded-lg px-3 py-1.5 font-semibold text-primary disabled:opacity-40"
                >
                  Назад
                </button>
                <span className="tabular-nums text-text-muted">
                  {page + 1} из {pages}
                </span>
                <button
                  disabled={page + 1 >= pages}
                  onClick={() => setPage(page + 1)}
                  className="rounded-lg px-3 py-1.5 font-semibold text-primary disabled:opacity-40"
                >
                  Дальше
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function answerTypeLabel(type: AnswerType) {
  return ANSWER_TYPES.find((t) => t.value === type)?.label ?? type;
}

function BankTaskCard({
  task,
  canEdit,
  onEdit,
  onDelete,
}: {
  task: BankTask;
  canEdit: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [showSolution, setShowSolution] = useState(false);
  return (
    <article className="sheet p-5">
      <header className="flex flex-wrap items-start gap-3">
        <span className="grid h-10 min-w-10 place-items-center rounded-full border-2 border-primary px-1.5 font-display text-sm font-extrabold text-primary">
          №{task.number}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{task.topic || "Без темы"}</p>
          <p className="text-xs text-text-muted">
            {task.own ? "Моё задание" : "Базовый банк"}
            {task.source ? `, ${task.source}` : ""}
          </p>
        </div>
        {canEdit && (
          <div className="flex gap-1">
            <button
              onClick={onEdit}
              aria-label="Изменить задание"
              className="grid h-8 w-8 place-items-center rounded-lg text-text-muted hover:bg-surface-muted hover:text-primary"
            >
              <Pencil size={15} />
            </button>
            <button
              onClick={onDelete}
              aria-label="Удалить задание"
              className="grid h-8 w-8 place-items-center rounded-lg text-text-muted hover:bg-danger/10 hover:text-danger"
            >
              <Trash2 size={15} />
            </button>
          </div>
        )}
      </header>

      <div className="mt-4">
        <TaskBody
          diagram={task.diagram}
          condition={task.condition}
          images={task.images}
          attachments={task.attachments}
        />
      </div>

      <footer className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border-subtle pt-3 text-sm">
        <span>
          <span className="text-text-muted">Ответ: </span>
          <span className="font-display font-bold">{task.answer.split("|").join(" или ")}</span>
          <span className="text-xs text-text-muted"> ({answerTypeLabel(task.answerType).toLowerCase()})</span>
        </span>
        {task.solution && (
          <button
            onClick={() => setShowSolution(!showSolution)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary"
          >
            Решение <ChevronDown size={13} className={showSolution ? "rotate-180" : ""} />
          </button>
        )}
      </footer>
      {showSolution && task.solution && (
        <MathText text={task.solution} className="mt-3 rounded-xl bg-surface-muted p-4 text-sm" />
      )}
    </article>
  );
}

function TaskEditor({
  exams,
  initial,
  defaultExam,
  defaultNumber,
  isAdmin,
  onClose,
  onSaved,
}: {
  exams: ExamDef[];
  initial: BankTask | null;
  defaultExam: string;
  defaultNumber: number | null;
  isAdmin: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [examCode, setExamCode] = useState(initial?.examCode ?? defaultExam);
  const exam = exams.find((e) => e.code === examCode);
  const [number, setNumber] = useState<number>(
    initial?.number ?? defaultNumber ?? exam?.numbers[0]?.number ?? 1,
  );
  const [topic, setTopic] = useState(initial?.topic ?? "");
  const [condition, setCondition] = useState(initial?.condition ?? "");
  const [images, setImages] = useState<string[]>(initial?.images ?? []);
  const [files, setFiles] = useState<{ url: string; name: string }[]>(
    (initial?.attachments ?? []).map((url, i) => ({ url, name: `Файл ${i + 1}` })),
  );
  const [answer, setAnswer] = useState(initial?.answer ?? "");
  const [answerType, setAnswerType] = useState<AnswerType>(initial?.answerType ?? "NUMBER");
  const [solution, setSolution] = useState(initial?.solution ?? "");
  const [source, setSource] = useState(initial?.source ?? "");
  const [target, setTarget] = useState<"own" | "base">("own");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const imageRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Подписанные ссылки из ответа API сохраняем без подписи — её добавит сервер
  const bare = (url: string) => url.split("?")[0];

  async function upload(list: FileList | null, kind: "image" | "file") {
    if (!list?.length) return;
    setUploadError(null);
    setUploading(true);
    try {
      for (const file of Array.from(list)) {
        const res = await uploadFile(file);
        if (kind === "image") setImages((prev) => [...prev, res.url]);
        else setFiles((prev) => [...prev, { url: res.url, name: res.originalName }]);
      }
    } catch (error) {
      setUploadError(apiError(error, "Не удалось загрузить файл"));
    } finally {
      setUploading(false);
    }
  }

  const save = useMutation({
    mutationFn: () => {
      const data = {
        examCode,
        number,
        topic: topic.trim() || undefined,
        condition: condition.trim(),
        images: images.map(bare),
        attachments: files.map((f) => bare(f.url)),
        answer: answer.trim(),
        answerType,
        solution: solution.trim() || undefined,
        source: source.trim() || undefined,
      };
      return initial ? bankApi.update(initial.id, data) : bankApi.create({ ...data, target });
    },
    onSuccess: onSaved,
  });

  const catalogTopic = exam?.numbers.find((n) => n.number === number)?.topic;
  const canSave = condition.trim() && answer.trim() && !uploading && !save.isPending;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (canSave) save.mutate();
      }}
      className="sheet space-y-4 p-5"
    >
      <div className="flex items-center justify-between">
        <h3 className="font-display font-semibold">{initial ? "Изменить задание" : "Новое задание"}</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть"
          className="text-text-muted hover:text-foreground"
        >
          <X size={18} />
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_8rem_1fr]">
        <select
          value={examCode}
          onChange={(e) => {
            setExamCode(e.target.value);
            setNumber(exams.find((x) => x.code === e.target.value)?.numbers[0]?.number ?? 1);
          }}
          className={inputClass}
          aria-label="Экзамен"
        >
          {exams.map((x) => (
            <option key={x.code} value={x.code}>
              {x.title}
            </option>
          ))}
        </select>
        <select
          value={number}
          onChange={(e) => setNumber(Number(e.target.value))}
          className={inputClass}
          aria-label="Номер задания"
        >
          {exam?.numbers.map((n) => (
            <option key={n.number} value={n.number}>
              №{n.number}
            </option>
          ))}
        </select>
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder={catalogTopic ? `Тема, например «${catalogTopic}»` : "Тема (необязательно)"}
          maxLength={120}
          className={inputClass}
        />
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <label className="block">
          <span className="text-xs font-semibold text-text-muted">Условие</span>
          <textarea
            value={condition}
            onChange={(e) => setCondition(e.target.value)}
            rows={7}
            placeholder={
              "Найдите корень уравнения $\\log_2(x+3)=4$.\n\nФормулы — между знаками $, отдельной строкой — между $$."
            }
            className={`${inputClass} mt-1 font-mono text-[13px]`}
          />
        </label>
        <div>
          <span className="text-xs font-semibold text-text-muted">Так увидит ученик</span>
          <div className="mt-1 min-h-[10rem] rounded-xl bg-surface-muted p-3 text-sm">
            {condition.trim() ? (
              <MathText text={condition} />
            ) : (
              <span className="text-text-muted">Начните писать условие слева</span>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-start gap-3">
        {images.map((url) => (
          <div key={url} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element -- подписанная ссылка API */}
            <img
              src={resolveFileUrl(url)}
              alt="Рисунок к заданию"
              className="h-24 rounded-lg border border-border-subtle bg-white object-contain"
            />
            <button
              type="button"
              onClick={() => setImages(images.filter((u) => u !== url))}
              aria-label="Убрать рисунок"
              className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-danger text-white"
            >
              <X size={12} />
            </button>
          </div>
        ))}
        <input
          ref={imageRef}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp"
          multiple
          className="hidden"
          onChange={(e) => {
            void upload(e.target.files, "image");
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => imageRef.current?.click()}
          disabled={uploading}
          className="flex h-24 w-32 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-border-subtle text-xs text-text-muted hover:border-primary/40 hover:text-primary disabled:opacity-60"
        >
          {uploading ? <Loader2 size={18} className="animate-spin" /> : <ImagePlus size={18} />}
          Рисунок
        </button>
      </div>

      <div>
        <div className="flex flex-wrap items-center gap-2">
          {files.map((f) => (
            <span
              key={f.url}
              className="inline-flex items-center gap-1.5 rounded-lg bg-surface-muted px-3 py-1.5 text-sm"
            >
              <Paperclip size={13} /> {f.name}
              <button
                type="button"
                onClick={() => setFiles(files.filter((x) => x.url !== f.url))}
                aria-label="Убрать файл"
                className="text-text-muted hover:text-danger"
              >
                <X size={13} />
              </button>
            </span>
          ))}
          <input
            ref={fileRef}
            type="file"
            multiple
            accept=".txt,.csv,.xlsx,.xls,.ods,.odt,.docx,.doc,.pdf"
            className="hidden"
            onChange={(e) => {
              void upload(e.target.files, "file");
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-border-subtle px-3 py-1.5 text-sm text-text-muted hover:border-primary/40 hover:text-primary"
          >
            <Paperclip size={13} /> Файл к заданию
          </button>
          <span className="text-xs text-text-muted">для информатики: txt, csv, xlsx</span>
        </div>
        {uploadError && <p className="mt-1 text-xs text-danger">{uploadError}</p>}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="text-xs font-semibold text-text-muted">Правильный ответ</span>
          <input
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder="0,5"
            maxLength={500}
            className={`${inputClass} mt-1`}
          />
          <span className="mt-1 block text-xs text-text-muted">
            Несколько верных вариантов — через |, например «3|-2»
          </span>
        </label>
        <label className="block">
          <span className="text-xs font-semibold text-text-muted">Как проверять</span>
          <select
            value={answerType}
            onChange={(e) => setAnswerType(e.target.value as AnswerType)}
            className={`${inputClass} mt-1`}
          >
            {ANSWER_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-text-muted">
            {ANSWER_TYPES.find((t) => t.value === answerType)?.hint}
          </span>
        </label>
      </div>

      <textarea
        value={solution}
        onChange={(e) => setSolution(e.target.value)}
        rows={3}
        placeholder="Решение или разбор (необязательно) — ученик увидит его после сдачи"
        className={inputClass}
      />
      <input
        value={source}
        onChange={(e) => setSource(e.target.value)}
        maxLength={200}
        placeholder="Источник (необязательно), например «ФИПИ, открытый банк»"
        className={inputClass}
      />

      {!initial && isAdmin && (
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="inline-flex items-center gap-2">
            <input type="radio" checked={target === "own"} onChange={() => setTarget("own")} />В мой банк
          </label>
          <label className="inline-flex items-center gap-2">
            <input type="radio" checked={target === "base"} onChange={() => setTarget("base")} />В базовый —
            увидят все преподаватели
          </label>
        </div>
      )}

      {save.isError && <p className="text-sm text-danger">{apiError(save.error, "Не удалось сохранить")}</p>}

      <button
        type="submit"
        disabled={!canSave}
        className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60"
      >
        {save.isPending ? "Сохраняем…" : initial ? "Сохранить" : "Добавить в банк"}
      </button>
    </form>
  );
}

function ImportPanel({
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
  onImported: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [target, setTarget] = useState<"own" | "base">(isAdmin ? "base" : "own");
  const [report, setReport] = useState<ImportReport | null>(null);
  const [examCode, setExamCode] = useState(defaultExam);
  const inputRef = useRef<HTMLInputElement>(null);

  const run = useMutation({
    mutationFn: (dryRun: boolean) => bankApi.importFile(file!, target, dryRun, examCode),
    onSuccess: (result) => {
      setReport(result);
      if (!result.dryRun) onImported();
    },
  });

  return (
    <section className="sheet space-y-4 p-5">
      <div className="flex items-center justify-between">
        <h3 className="font-display font-semibold">Импорт из Excel</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть"
          className="text-text-muted hover:text-foreground"
        >
          <X size={18} />
        </button>
      </div>
      <div className="max-w-3xl space-y-1.5 text-sm text-text-muted">
        <p>
          Первая строка — заголовки: <b className="text-foreground">Номер, Условие, Ответ</b>; по желанию —
          Экзамен, Тип ответа, Тема, Решение, Источник, ID, Прототип, Картинка, Файл. Если столбца «Экзамен»
          нет, задания попадут в экзамен, выбранный ниже. Картинки можно вставить прямо в ячейку строки или
          поверх неё.
        </p>
        <p>
          Файлы для информатики: положите таблицу и файлы в один zip-архив, а в столбце «Файл» напишите их
          имена. Повторный импорт той же таблицы не создаёт дублей.
        </p>
        <a
          href="/bank-template.xlsx"
          download
          className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
        >
          <Download size={14} /> Шаблон таблицы
        </a>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,.zip"
          className="hidden"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setReport(null);
          }}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-xl border-2 border-dashed border-border-subtle px-4 py-2.5 text-sm font-medium text-text-muted hover:border-primary/40 hover:text-primary"
        >
          <FileSpreadsheet size={16} /> {file ? file.name : "Выбрать .xlsx или .zip"}
        </button>
        <select
          value={examCode}
          onChange={(e) => {
            setExamCode(e.target.value);
            setReport(null);
          }}
          className="rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm"
          aria-label="Экзамен для строк без столбца «Экзамен»"
          title="Для строк, где экзамен не указан в таблице"
        >
          {exams.map((x) => (
            <option key={x.code} value={x.code}>
              {x.title}
            </option>
          ))}
        </select>
        {isAdmin && (
          <select
            value={target}
            onChange={(e) => {
              setTarget(e.target.value as "own" | "base");
              setReport(null);
            }}
            className="rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm"
            aria-label="Куда импортировать"
          >
            <option value="base">В базовый банк</option>
            <option value="own">В мой банк</option>
          </select>
        )}
        <button
          type="button"
          disabled={!file || run.isPending}
          onClick={() => run.mutate(true)}
          className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60"
        >
          {run.isPending && run.variables === true ? "Проверяем…" : "Проверить таблицу"}
        </button>
      </div>

      {run.isError && (
        <p className="text-sm text-danger">{apiError(run.error, "Не удалось прочитать файл")}</p>
      )}

      {report && (
        <div className="space-y-3">
          <p className="text-sm">
            {report.dryRun ? "Будет добавлено" : "Добавлено"}: <b>{report.created}</b>
            {report.updated ? (
              <>
                , {report.dryRun ? "обновлено будет" : "обновлено"}: <b>{report.updated}</b>
              </>
            ) : null}
            {report.skipped ? <>, уже есть в банке: {report.skipped}</> : null}
            {report.errors.length ? (
              <>
                , с ошибками: <b className="text-danger">{report.errors.length}</b>
              </>
            ) : null}
          </p>

          {report.errors.length > 0 && (
            <ul className="max-h-48 space-y-1 overflow-y-auto rounded-xl bg-danger/5 p-3 text-xs">
              {report.errors.map((e, i) => (
                <li key={i}>
                  <b>
                    {e.sheet}, строка {e.row}:
                  </b>{" "}
                  {e.message}
                </li>
              ))}
            </ul>
          )}
          {report.warnings.length > 0 && (
            <ul className="max-h-40 space-y-1 overflow-y-auto rounded-xl bg-[var(--marker-yellow)]/15 p-3 text-xs">
              {report.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          )}

          {report.dryRun && report.preview.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-text-muted">
                  <tr>
                    <th className="py-1 pr-3">Строка</th>
                    <th className="py-1 pr-3">№</th>
                    <th className="py-1 pr-3">Условие</th>
                    <th className="py-1 pr-3">Ответ</th>
                    <th className="py-1">Рисунки</th>
                  </tr>
                </thead>
                <tbody>
                  {report.preview.slice(0, 15).map((p) => (
                    <tr
                      key={`${p.sheet}-${p.row}`}
                      className={`border-t border-border-subtle ${p.duplicate ? "opacity-50" : ""}`}
                    >
                      <td className="py-1.5 pr-3 tabular-nums">{p.row}</td>
                      <td className="py-1.5 pr-3 font-semibold">{p.number}</td>
                      <td className="max-w-md truncate py-1.5 pr-3">{p.condition || "—"}</td>
                      <td className="py-1.5 pr-3 font-semibold">{p.answer}</td>
                      <td className="py-1.5 tabular-nums">{p.images || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {report.dryRun && report.created + report.updated > 0 && (
            <button
              type="button"
              disabled={run.isPending}
              onClick={() => run.mutate(false)}
              className="rounded-xl bg-[var(--pen-green)] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
            >
              {run.isPending ? "Импортируем…" : `Импортировать ${report.created + report.updated}`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
