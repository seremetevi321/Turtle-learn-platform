import { api } from "./api";
import type { AuthUser, TeacherStatus } from "./types";

export type PayType = "FIXED" | "PERCENT";
export type LinkStatus = "ACTIVE" | "PAUSED" | "ARCHIVED";
export type LessonStatus = "SCHEDULED" | "COMPLETED" | "CANCELLED";

export interface MoneyTotals {
  lessons: number;
  charged: number;
  received: number;
  accrued: number;
  paidOut: number;
  margin: number;
  owedToTeachers: number;
  studentDebt: number;
  unpricedLessons: number;
}

export interface AdminOverview {
  month: string;
  teachers: { approved: number; pending: number };
  activeStudents: number;
  money: MoneyTotals;
}

export interface AdminTeacherRow {
  id: string;
  fullName: string;
  email: string | null;
  subjects: string[];
  status: TeacherStatus;
  approvedAt: string | null;
  dismissedAt: string | null;
  registeredAt: string;
  lastSeenAt: string | null;
  activeStudents: number;
  lessons: { completed: number; cancelled: number; scheduled: number };
  hours: number;
  homeworkWaiting: number;
  avgCheckHours: number | null;
  messages: number;
  accrued: number;
  owed: number;
}

export interface PricedLink {
  linkId: string;
  status: LinkStatus;
  since: string;
  archivedAt: string | null;
  pricePerLesson: number | null;
  teacherPayType: PayType | null;
  teacherPayValue: number | null;
  teacherPayPerLesson: number | null;
}

export interface TeacherLedger {
  teacherId: string;
  name: string;
  lessons: number;
  charged: number;
  accrued: number;
  paidOut: number;
  owed: number;
  unpricedLessons: number;
}

export interface StudentLedger {
  studentId: string;
  name: string;
  lessons: number;
  charged: number;
  paid: number;
  balance: number;
  unpricedLessons: number;
}

export interface MoneyRecord {
  id: string;
  amount: number;
  paidAt: string;
  note: string | null;
}

export interface AdminTeacherDetail extends AdminTeacherRow {
  bio: string | null;
  timezone: string;
  month: string;
  money: TeacherLedger | null;
  students: (PricedLink & {
    student: { id: string; fullName: string; grade: string | null };
    lessonsThisMonth: number;
    lastLessonAt: string | null;
    nextLessonAt: string | null;
  })[];
  lessonList: {
    id: string;
    startAt: string;
    endAt: string;
    status: LessonStatus;
    subject: string | null;
    studentName: string;
    charge: number | null;
    pay: number | null;
  }[];
  payouts: MoneyRecord[];
}

export interface AdminStudentRow {
  id: string;
  fullName: string;
  grade: string | null;
  email: string | null;
  lastSeenAt: string | null;
  teachers: { linkId: string; teacherId: string; name: string; status: LinkStatus }[];
  lastLessonAt: string | null;
  lessonsThisMonth: number;
  balance: number;
}

export interface AdminStudentDetail {
  id: string;
  fullName: string;
  grade: string | null;
  email: string | null;
  registeredAt: string;
  lastSeenAt: string | null;
  money: StudentLedger | null;
  links: (PricedLink & { teacher: { id: string; fullName: string } })[];
  lessons: {
    id: string;
    startAt: string;
    status: LessonStatus;
    subject: string | null;
    teacherName: string;
    charge: number | null;
  }[];
  payments: MoneyRecord[];
  mockExams: {
    id: string;
    title: string;
    subject: string | null;
    score: number | null;
    maxScore: number | null;
    checkedAt: string;
    teacher: { fullName: string };
  }[];
  checkIns: {
    id: string;
    weekStart: string;
    teacherName: string;
    reportedLessons: number;
    rating: number | null;
    comment: string | null;
  }[];
}

export interface AdminLedger {
  month: string;
  totals: MoneyTotals;
  teachers: TeacherLedger[];
  students: StudentLedger[];
}

export interface AdminConversation {
  id: string;
  type: "DIRECT" | "GROUP";
  title: string;
  teacher: { id: string; fullName: string };
  participants: string[];
  lastMessageAt: string;
  messages: number;
  flagged: number;
}

export interface ContactHit {
  kind: "phone" | "messenger" | "username" | "card" | "phrase";
  label: string;
  match: string;
}

export interface AdminMessage {
  id: string;
  text: string | null;
  attachmentUrl: string | null;
  createdAt: string;
  senderRole: string;
  senderName: string;
  hits: ContactHit[];
}

export interface AdminSignals {
  contacts: {
    messageId: string;
    conversationId: string;
    text: string;
    createdAt: string;
    senderRole: string;
    senderName: string;
    teacher: { id: string; fullName: string } | null;
    hits: ContactHit[];
  }[];
  atRisk: {
    linkId: string;
    teacher: { id: string; fullName: string };
    student: { id: string; fullName: string };
    reason: string;
    since: string | null;
  }[];
  checkIns: {
    checkInId: string;
    weekStart: string;
    student: { id: string; fullName: string };
    teacher: { id: string; fullName: string };
    reported: number;
    recorded: number;
    comment: string | null;
  }[];
}

const get = <T,>(url: string, params?: Record<string, string | undefined>) =>
  api.get<T>(url, { params }).then((r) => r.data);

export const adminApi = {
  overview: (month?: string) => get<AdminOverview>("/admin/overview", { month }),
  teachers: (month?: string) => get<AdminTeacherRow[]>("/admin/teachers", { month }),
  teacher: (id: string, month?: string) => get<AdminTeacherDetail>(`/admin/teachers/${id}`, { month }),
  approve: (id: string) => api.post(`/admin/teachers/${id}/approve`).then((r) => r.data),
  dismiss: (id: string) => api.post(`/admin/teachers/${id}/dismiss`).then((r) => r.data),
  /** Временный пароль показывается один раз; все сессии пользователя закрываются */
  resetPassword: (kind: "teachers" | "students", id: string) =>
    api
      .post<{ email: string | null; temporaryPassword: string }>(`/admin/${kind}/${id}/reset-password`)
      .then((r) => r.data),
  setPricing: (
    linkId: string,
    data: { pricePerLesson: number | null; teacherPayType: PayType | null; teacherPayValue: number | null },
  ) => api.patch(`/admin/links/${linkId}/pricing`, data).then((r) => r.data),
  completeLesson: (id: string) => api.post(`/admin/lessons/${id}/complete`).then((r) => r.data),
  cancelLesson: (id: string) => api.post(`/admin/lessons/${id}/cancel`).then((r) => r.data),
  students: (month?: string) => get<AdminStudentRow[]>("/admin/students", { month }),
  student: (id: string) => get<AdminStudentDetail>(`/admin/students/${id}`),
  ledger: (month?: string) => get<AdminLedger>("/admin/finance", { month }),
  records: (month?: string) =>
    get<{
      payments: (MoneyRecord & { student: { fullName: string } })[];
      payouts: (MoneyRecord & { teacher: { fullName: string } })[];
    }>("/admin/finance/records", { month }),
  addPayment: (data: { studentId: string; amount: number; paidAt?: string; note?: string }) =>
    api.post("/admin/payments", data).then((r) => r.data),
  removePayment: (id: string) => api.delete(`/admin/payments/${id}`).then((r) => r.data),
  addPayout: (data: { teacherId: string; amount: number; paidAt?: string; note?: string }) =>
    api.post("/admin/payouts", data).then((r) => r.data),
  removePayout: (id: string) => api.delete(`/admin/payouts/${id}`).then((r) => r.data),
  conversations: (filter: { teacherId?: string; studentId?: string } = {}) =>
    get<AdminConversation[]>("/admin/conversations", filter),
  messages: (id: string) => get<AdminMessage[]>(`/admin/conversations/${id}/messages`),
  signals: () => get<AdminSignals>("/admin/signals"),
};

export const meApi = {
  me: () => get<AuthUser>("/auth/me"),
};

export const checkInsApi = {
  pending: () =>
    get<{ linkId: string; teacherName: string; weekStart: string; weekEnd: string }[]>(
      "/student/check-ins/pending",
    ),
  submit: (data: { linkId: string; weekStart: string; reportedLessons: number; rating?: number; comment?: string }) =>
    api.post("/student/check-ins", data).then((r) => r.data),
};

export const rub = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : `${n.toLocaleString("ru-RU")} ₽`;

export function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function shortDate(iso: string | null | undefined) {
  return iso ? new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "short" }) : "—";
}

/** «был сегодня», «3 дня назад» — для активности */
export function ago(iso: string | null | undefined) {
  if (!iso) return "не заходил";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "сегодня";
  if (days === 1) return "вчера";
  if (days < 5) return `${days} дня назад`;
  if (days < 21) return `${days} дней назад`;
  return shortDate(iso);
}

// ── Витрина преподавателей на главной ──

export interface ShowcaseCard {
  id: string;
  fullName: string;
  /** Подписанная ссылка на фото (или null) */
  photoUrl: string | null;
  subjects: string[];
  headline: string | null;
  description: string;
  isPublished: boolean;
  position: number;
}

export interface ShowcaseInput {
  fullName: string;
  photoUrl: string | null;
  subjects: string[];
  headline: string;
  description: string;
  isPublished: boolean;
}

/** Путь к файлу без подписи: сервер хранит именно его */
const bare = (url: string | null) => (url ? url.split("?")[0] : null);

export const showcaseApi = {
  list: () => api.get<ShowcaseCard[]>("/admin/showcase").then((r) => r.data),
  create: (data: ShowcaseInput) =>
    api.post<ShowcaseCard>("/admin/showcase", { ...data, photoUrl: bare(data.photoUrl) }).then((r) => r.data),
  update: (id: string, data: ShowcaseInput) =>
    api.patch<ShowcaseCard>(`/admin/showcase/${id}`, { ...data, photoUrl: bare(data.photoUrl) }).then((r) => r.data),
  setPublished: (card: ShowcaseCard, isPublished: boolean) =>
    api
      .patch<ShowcaseCard>(`/admin/showcase/${card.id}`, {
        fullName: card.fullName,
        photoUrl: bare(card.photoUrl),
        subjects: card.subjects,
        headline: card.headline ?? "",
        description: card.description,
        isPublished,
      })
      .then((r) => r.data),
  remove: (id: string) => api.delete(`/admin/showcase/${id}`).then((r) => r.data),
  reorder: (ids: string[]) => api.put("/admin/showcase/order", { ids }).then((r) => r.data),
};
