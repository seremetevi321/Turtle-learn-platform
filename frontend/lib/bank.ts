import { api } from "./api";

export type AnswerType = "NUMBER" | "TEXT" | "DIGITS" | "DIGITS_ANY" | "NUMBER_LIST";
export type BankScope = "all" | "base" | "own" | "builtin";

export interface TaskCount {
  number: number;
  base: number;
  own: number;
  builtin: number;
}

export function taskCount(c: TaskCount | undefined, scope: BankScope) {
  return !c ? 0 : scope === "all" ? c.base + c.own : c[scope];
}

export function replacementPlan(tasks: BankTask[], task: BankTask) {
  const block =
    task.examCode === "OGE_MATH" &&
    task.number <= 5 &&
    [1, 2, 3, 4, 5].every((n) => tasks.filter((t) => t.number === n).length === 1);
  return (block ? [1, 2, 3, 4, 5] : [task.number]).map((number) => ({ number, count: 1 }));
}

export function swapTasks(tasks: BankTask[], task: BankTask, replacements: BankTask[]) {
  return tasks.map((t) =>
    replacements.length === 1
      ? t.id === task.id
        ? replacements[0]
        : t
      : (replacements.find((next) => next.number === t.number) ?? t),
  );
}

export interface ExamNumber {
  number: number;
  points: number;
  topic?: string;
}

export interface ExamDef {
  code: string;
  title: string;
  subject: string;
  numbers: ExamNumber[];
}

export type MathDiagram =
  | { kind: "series"; values: number[]; labels: string[]; unit: string }
  | { kind: "functions"; curved: boolean; intercept: number; slope: number }
  | { kind: "route" | "triangle" | "midpoint"; width: number; height: number };

export interface BankTask {
  id: string;
  ownerTeacherId: string | null;
  examCode: string;
  number: number;
  topic: string | null;
  condition: string;
  diagram?: MathDiagram | null;
  images: string[];
  attachments: string[];
  answer: string;
  answerType: AnswerType;
  solution: string | null;
  source: string | null;
  prototype?: string | null;
  createdAt: string;
  /** Задание из личного банка этого преподавателя */
  own: boolean;
  seenBefore?: boolean;
  repeatMistake?: boolean;
  collectionId?: string | null;
  collection?: Pick<BankCollection, "title" | "state" | "author"> | null;
  subtopic?: string | null;
  difficulty?: string | null;
  hint?: string | null;
  year?: number | null;
  page?: string | null;
  bookNumber?: string | null;
  tags?: string[];
  blockKey?: string | null;
}

export type BankTaskInput = Pick<
  BankTask,
  "examCode" | "number" | "condition" | "images" | "attachments" | "answer" | "answerType"
> & {
  topic?: string;
  solution?: string;
  hint?: string;
  subtopic?: string;
  difficulty?: string;
  tags?: string[];
  prototype?: string;
  year?: number | null;
  page?: string;
  bookNumber?: string;
  source?: string;
  target?: "base" | "own";
};

export type CollectionAction = "approve" | "reject" | "submit" | "withdraw" | "archive";
export interface BankCollection {
  id: string;
  title: string;
  state: "PRIVATE" | "REVIEW" | "SHARED" | "REJECTED" | "ARCHIVED";
  note: string | null;
  own: boolean;
  author?: { fullName: string } | null;
  imported: number;
  skipped: number;
  createdAt: string;
  _count: { tasks: number };
  exams: string[];
}
export type Cells = Record<string, string>;
export interface ImportReport {
  collectionId?: string;
  rows: {
    sheet: string;
    row: number;
    cells: Cells;
    issue?: string;
    similar?: boolean;
    duplicate?: boolean;
    excluded?: boolean;
    imageCount: number;
    fileCount: number;
    thumbnails: string[];
  }[];
  dryRun: boolean;
  created: number;
  updated: number;
  skipped: number;
  errors: { sheet: string; row: number; message: string }[];
  warnings: string[];
  preview: {
    sheet: string;
    row: number;
    exam: string;
    number: number;
    condition: string;
    answer: string;
    answerType: AnswerType;
    images: number;
    files: number;
    duplicate: boolean;
  }[];
}

export type TrainingStatus = "ASSIGNED" | "SUBMITTED";

export interface Training {
  id: string;
  linkId: string;
  title: string;
  examCode: string;
  status: TrainingStatus;
  score: number | null;
  maxScore: number;
  dueAt: string | null;
  submittedAt: string | null;
  createdAt: string;
  student?: { fullName: string };
  teacher?: { fullName: string };
  _count?: { items: number };
  items?: { answer: string | null }[];
}

/** Задание в тренировке глазами ученика: ответ и решение — только после сдачи */
export interface StudentTrainingItem {
  id: string;
  order: number;
  number: number;
  points: number;
  answer: string | null;
  isCorrect: boolean | null;
  task?: {
    id: string;
    examCode: string;
    number: number;
    topic: string | null;
    condition: string;
    diagram?: MathDiagram | null;
    images: string[];
    attachments: string[];
    answerType: AnswerType;
    answer?: string;
    solution?: string | null;
    hint?: string | null;
  };
}

export interface StudentTraining extends Omit<Training, "items"> {
  items: StudentTrainingItem[];
  /** Задан — это пробник из спецработ, а не тренировка */
  specialWorkId?: string | null;
  homeworkId?: string | null;
}

export interface TeacherTraining extends Omit<Training, "items"> {
  items: (Omit<StudentTrainingItem, "task"> & { task: BankTask })[];
}

export interface NumberStat {
  examCode: string;
  number: number;
  total: number;
  correct: number;
}

export const ANSWER_TYPES: { value: AnswerType; label: string; hint: string }[] = [
  { value: "NUMBER", label: "Число", hint: "0,5 и 0.5 считаются одинаково" },
  { value: "TEXT", label: "Слово", hint: "регистр и «ё» не важны" },
  { value: "DIGITS", label: "Цифры по порядку", hint: "например, 132 — для соответствий" },
  { value: "DIGITS_ANY", label: "Цифры в любом порядке", hint: "24 = 42 — для выбора верных утверждений" },
  { value: "NUMBER_LIST", label: "Несколько чисел", hint: "по порядку через пробел: 12 345" },
];

/** Подсказка ученику, как записать ответ */
export const ANSWER_INPUT_HINT: Record<AnswerType, string> = {
  NUMBER: "Число. Дробь — через запятую: 0,5",
  TEXT: "Слово или фраза",
  DIGITS: "Цифры подряд, без пробелов и запятых: 132",
  DIGITS_ANY: "Номера верных вариантов подряд, в любом порядке",
  NUMBER_LIST: "Числа по порядку через пробел",
};

export const bankApi = {
  exams: () => api.get<ExamDef[]>("/bank/exams").then((r) => r.data),
  me: () => api.get<{ isBankAdmin: boolean }>("/teacher/bank/me").then((r) => r.data),
  list: (params: {
    examCode: string;
    number?: number;
    scope?: BankScope;
    collectionId?: string;
    difficulty?: string;
    q?: string;
    skip?: number;
  }) =>
    api
      .get<{ items: BankTask[]; total: number; pageSize: number }>("/teacher/bank", { params })
      .then((r) => r.data),
  collections: () => api.get<BankCollection[]>("/teacher/bank/collections").then((r) => r.data),
  action: (id: string, action: CollectionAction, note?: string) =>
    api.post(`/teacher/bank/collections/${id}`, { action, note }),
  suggest: (id: string) => api.post(`/teacher/bank/${id}/suggest`),
  counts: (examCode: string, collectionId?: string) =>
    api
      .get<TaskCount[]>("/teacher/bank/counts", {
        params: { examCode, collectionId },
      })
      .then((r) => r.data),
  create: (data: BankTaskInput) => api.post<BankTask>("/teacher/bank", data).then((r) => r.data),
  update: (id: string, data: BankTaskInput) =>
    api.put<BankTask>(`/teacher/bank/${id}`, data).then((r) => r.data),
  remove: (id: string) => api.delete(`/teacher/bank/${id}`).then((r) => r.data),
  importFile: (
    file: File,
    target: "base" | "own",
    dryRun: boolean,
    examCode: string,
    title: string,
    edits: Record<number, Cells>,
  ) => {
    const form = new FormData();
    form.append("file", file);
    form.append("title", title.trim());
    form.append("edits", JSON.stringify(Object.entries(edits).map(([id, cells]) => [Number(id), cells])));
    return api
      .post<ImportReport>("/teacher/bank/import", form, {
        params: { target, dryRun: dryRun ? "1" : "0", examCode },
        timeout: 10 * 60 * 1000,
      })
      .then((r) => r.data);
  },
};

export interface MockVariant {
  id: string;
  authorId: string;
  title: string;
  examCode: string;
  isPublic: boolean;
  createdAt: string;
  own: boolean;
  author?: { fullName: string };
  _count?: { items: number; trainings: number };
  items?: { id: string; order: number; task: BankTask }[];
}

export const mockApi = {
  variants: (examCode?: string) =>
    api.get<MockVariant[]>("/teacher/mock-variants", { params: { examCode } }).then((r) => r.data),
  variant: (id: string) => api.get<MockVariant>(`/teacher/mock-variants/${id}`).then((r) => r.data),
  saveVariant: (data: { title: string; examCode: string; taskIds: string[]; isPublic: boolean }) =>
    api.post<MockVariant>("/teacher/mock-variants", data).then((r) => r.data),
  updateVariant: (id: string, data: { title?: string; isPublic?: boolean }) =>
    api.patch(`/teacher/mock-variants/${id}`, data).then((r) => r.data),
  removeVariant: (id: string) => api.delete(`/teacher/mock-variants/${id}`).then((r) => r.data),
  assign: (data: {
    linkIds: string[];
    title: string;
    variantId?: string;
    examCode?: string;
    taskIds?: string[];
    dueAt?: string;
  }) => api.post<{ created: number }>("/teacher/mock-exams", data).then((r) => r.data),
};

export const trainingsApi = {
  repeatPlan: (data: {
    linkId: string;
    examCode: string;
    scope: BankScope;
    collectionId?: string;
    level?: "basic" | "advanced";
  }) =>
    api.post<{ number: number; count: number }[]>("/teacher/trainings/repeat-plan", data).then((r) => r.data),
  pick: (data: {
    linkId?: string;
    examCode: string;
    plan: { number: number; count: number }[];
    scope?: BankScope;
    collectionId?: string;
    repeatMistakes?: boolean;
    level?: "basic" | "advanced";
    exclude?: string[];
  }) =>
    api
      .post<{
        tasks: BankTask[];
        shortage: { number: number; requested: number; found: number }[];
      }>("/teacher/trainings/pick", data)
      .then((r) => r.data),
  create: (data: {
    asHomework?: boolean;
    linkId: string;
    title: string;
    examCode: string;
    taskIds: string[];
    dueAt?: string;
  }) => api.post<Training>("/teacher/trainings", data).then((r) => r.data),
  teacherList: (linkId?: string) =>
    api.get<Training[]>("/teacher/trainings", { params: { linkId } }).then((r) => r.data),
  teacherGet: (id: string) => api.get<TeacherTraining>(`/teacher/trainings/${id}`).then((r) => r.data),
  remove: (id: string) => api.delete(`/teacher/trainings/${id}`).then((r) => r.data),
  teacherStats: (linkId: string) =>
    api.get<NumberStat[]>(`/teacher/trainings/stats/${linkId}`).then((r) => r.data),

  studentList: () => api.get<Training[]>("/student/trainings").then((r) => r.data),
  studentGet: (id: string) => api.get<StudentTraining>(`/student/trainings/${id}`).then((r) => r.data),
  studentStats: () => api.get<NumberStat[]>("/student/trainings/stats").then((r) => r.data),
  saveAnswers: (id: string, answers: { itemId: string; answer: string }[]) =>
    api.patch(`/student/trainings/${id}/answers`, { answers }).then((r) => r.data),
  submit: (id: string, answers: { itemId: string; answer: string }[]) =>
    api.post<StudentTraining>(`/student/trainings/${id}/submit`, { answers }).then((r) => r.data),
};

export function apiError(error: unknown, fallback: string) {
  const message = (error as { response?: { data?: { message?: string | string[] } } })?.response?.data
    ?.message;
  return Array.isArray(message) ? message.join(", ") : (message ?? fallback);
}
