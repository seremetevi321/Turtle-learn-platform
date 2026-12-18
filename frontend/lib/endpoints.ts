import { api } from "./api";
import type {
  AuthUser,
  ChatMessage,
  Conversation,
  FileLibraryItem,
  Homework,
  Lesson,
  Role,
  StudentProfile,
  TeacherProfile,
  TeacherStudentLink,
} from "./types";

interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

export const authApi = {
  register: (data: { email: string; password: string; fullName: string; role: Role; consent: true }) =>
    api.post<AuthResponse>("/auth/register", data).then((r) => r.data),
  login: (data: { email: string; password: string }) =>
    api.post<AuthResponse>("/auth/login", data).then((r) => r.data),
  /** Смена пароля: остальные устройства выходят, это получает новую сессию */
  changePassword: (data: { currentPassword: string; newPassword: string }) =>
    api.post<AuthResponse>("/auth/change-password", data).then((r) => r.data),
  /** Что умеет сервер: можно ли восстановить пароль по почте */
  config: () => api.get<{ emailEnabled: boolean }>("/auth/config").then((r) => r.data),
  forgotPassword: (email: string) => api.post("/auth/forgot-password", { email }).then((r) => r.data),
  resetPassword: (token: string, newPassword: string) =>
    api.post<AuthResponse>("/auth/reset-password", { token, newPassword }).then((r) => r.data),
  verifyEmail: (token: string) => api.post("/auth/verify-email", { token }).then((r) => r.data),
  resendVerification: () =>
    api.post<{ ok: boolean; alreadyVerified?: boolean }>("/auth/resend-verification").then((r) => r.data),
};

export const linksApi = {
  myStudents: () => api.get<TeacherStudentLink[]>("/teacher/students").then((r) => r.data),
  myTeachers: () => api.get<TeacherStudentLink[]>("/student/teachers").then((r) => r.data),
  /** Бывшие ученики — для истории */
  archivedStudents: () => api.get<TeacherStudentLink[]>("/teacher/students/archived").then((r) => r.data),
  /** Преподаватель завершает занятия: история остаётся, писать нельзя */
  archive: (linkId: string) => api.post(`/teacher/students/${linkId}/archive`).then((r) => r.data),
  /** Ученик сам уходит от преподавателя */
  leave: (linkId: string) => api.post(`/student/teachers/${linkId}/leave`).then((r) => r.data),
  addNote: (linkId: string, text: string) =>
    api.post(`/teacher/students/${linkId}/notes`, { text }).then((r) => r.data),
  listNotes: (linkId: string) => api.get(`/teacher/students/${linkId}/notes`).then((r) => r.data),
};

export interface Invite {
  id: string;
  code: string;
  createdAt: string;
  expiresAt: string;
}

export const invitesApi = {
  create: () => api.post<Invite>("/teacher/invites").then((r) => r.data),
  list: () => api.get<Invite[]>("/teacher/invites").then((r) => r.data),
  revoke: (id: string) => api.delete(`/teacher/invites/${id}`).then((r) => r.data),
  redeem: (code: string) =>
    api.post<TeacherStudentLink>("/student/invites/redeem", { code }).then((r) => r.data),
};

export const scheduleApi = {
  moveLesson: (data: { id: string; startAt: string; previousStart: string }) =>
    api.patch("/teacher/lessons/" + data.id + "/move", {
      startAt: data.startAt,
      previousStart: data.previousStart,
    }),
  teacherLessons: () => api.get<Lesson[]>("/teacher/lessons").then((r) => r.data),
  studentLessons: () => api.get<Lesson[]>("/student/lessons").then((r) => r.data),
  createLesson: (data: {
    linkId: string;
    startAt: string;
    endAt: string;
    subject?: string;
    attachments?: string[];
    meetingUrl?: string;
  }) => api.post<Lesson>("/teacher/lessons", data).then((r) => r.data),
  cancelLesson: ({ id, startAt }: Lesson) =>
    api.patch(`/teacher/lessons/${id}/cancel`, { previousStart: startAt }).then((r) => r.data),
  completeLesson: (id: string) => api.patch(`/teacher/lessons/${id}/complete`).then((r) => r.data),
};

export const homeworkApi = {
  teacherList: () => api.get<Homework[]>("/teacher/homework").then((r) => r.data),
  studentList: () => api.get<Homework[]>("/student/homework").then((r) => r.data),
  create: (data: {
    linkId: string;
    title: string;
    description?: string;
    dueAt?: string;
    attachments?: string[];
    topics?: string[];
  }) => api.post<Homework>("/teacher/homework", data).then((r) => r.data),
  submit: (id: string, data: { submissionText?: string; submissionFiles?: string[] }) =>
    api.patch<Homework>(`/student/homework/${id}/submit`, data).then((r) => r.data),
  grade: (id: string, data: { grade?: string; feedback?: string }) =>
    api.patch<Homework>(`/teacher/homework/${id}/grade`, data).then((r) => r.data),
};

export const filesApi = {
  listForLink: (linkId: string) => api.get<FileLibraryItem[]>(`/files/link/${linkId}`).then((r) => r.data),
  add: (data: { linkId: string; title: string; fileUrl: string; folder?: string }) =>
    api.post<FileLibraryItem>("/files", data).then((r) => r.data),
};

export interface VideoLesson {
  id: string;
  teacherId: string;
  title: string;
  description?: string | null;
  /** https://… (YouTube, Rutube, VK) или /uploads/… (загруженный файл) */
  videoUrl: string;
  visibility: string;
  createdAt: string;
  /** Есть в списке ученика: чей это разбор */
  teacher?: { fullName: string };
}

export const videoLessonsApi = {
  create: (data: { title: string; description?: string; videoUrl: string; visibility?: string }) =>
    api.post<VideoLesson>("/teacher/video-lessons", data).then((r) => r.data),
  listOwn: () => api.get<VideoLesson[]>("/teacher/video-lessons").then((r) => r.data),
  listForStudent: () => api.get<VideoLesson[]>("/student/video-lessons").then((r) => r.data),
  remove: (id: string) => api.delete(`/teacher/video-lessons/${id}`).then((r) => r.data),
};

export interface FullTeacherProfile {
  id: string;
  fullName: string;
  bio: string | null;
  subjects: string[];
  avatarUrl: string | null;
  /** IANA-пояс: по нему раскладывается постоянное расписание */
  timezone?: string;
}

export interface FullStudentProfile {
  id: string;
  fullName: string;
  grade: string | null;
  avatarUrl: string | null;
}

export const profileApi = {
  getTeacher: () => api.get<FullTeacherProfile>("/teacher/profile").then((r) => r.data),
  updateTeacher: (data: {
    fullName?: string;
    bio?: string;
    subjects?: string[];
    timezone?: string;
    avatarUrl?: string | null;
  }) => api.patch<FullTeacherProfile>("/teacher/profile", data).then((r) => r.data),
  getStudent: () => api.get<FullStudentProfile>("/student/profile").then((r) => r.data),
  updateStudent: (data: { fullName?: string; grade?: string; avatarUrl?: string | null }) =>
    api.patch<FullStudentProfile>("/student/profile", data).then((r) => r.data),
};

export interface GoalStep {
  id: string;
  title: string;
  completed: boolean;
  order: number;
}

export interface Goal {
  id: string;
  title: string;
  subject: string | null;
  targetDate: string | null;
  targetScore: number | null;
  createdAt: string;
  steps: GoalStep[];
}

export const goalsApi = {
  list: () => api.get<Goal[]>("/student/goals").then((r) => r.data),
  create: (data: {
    title: string;
    subject?: string;
    targetDate?: string;
    targetScore?: number;
    steps: string[];
  }) => api.post<Goal>("/student/goals", data).then((r) => r.data),
  toggleStep: (stepId: string) =>
    api.patch<GoalStep>(`/student/goals/steps/${stepId}/toggle`).then((r) => r.data),
  remove: (goalId: string) => api.delete(`/student/goals/${goalId}`).then((r) => r.data),
};

export interface Achievement {
  id: string;
  emoji: string;
  title: string;
  description: string;
  achieved: boolean;
  progressLabel: string;
}

export const achievementsApi = {
  list: () => api.get<Achievement[]>("/student/achievements").then((r) => r.data),
};

export const publicApi = {
  getTeacher: (teacherId: string) =>
    api.get<FullTeacherProfile>(`/public/teachers/${teacherId}`).then((r) => r.data),
};

export type SpecialWorkType = "MOCK_EXAM" | "TEST" | "QUIZ";
export type ScoreScale = "POINTS_100" | "POINTS_5";
export type SpecialWorkStatus = "ASSIGNED" | "SUBMITTED" | "CHECKED" | "OVERDUE";

/** Критерий оценивания работы: «К1. Формулировка проблемы — 1 балл» */
export interface WorkCriterion {
  id: string;
  title: string;
  maxPoints: number;
  awardedPoints: number | null;
  comment: string | null;
  order: number;
}

export interface SpecialWork {
  id: string;
  type: SpecialWorkType;
  scale: ScoreScale;
  title: string;
  subject: string | null;
  description: string | null;
  attachments: string[];
  dueAt: string | null;
  status: SpecialWorkStatus;
  submissionText: string | null;
  submissionFiles: string[];
  score: number | null;
  /** Максимум работы. null — берём из шкалы (100 или 5) */
  maxScore: number | null;
  feedback: string | null;
  topics: string[];
  criteria: WorkCriterion[];
  createdAt: string;
  teacher?: TeacherProfile;
  student?: StudentProfile;
  /** Пробник из банка: решается на платформе и проверяется сам */
  training?: { id: string; status: "ASSIGNED" | "SUBMITTED" } | null;
}

/** Максимум работы с учётом критериев: первичный балл экзамена — не 100 и не 5 */
export function workMaxScore(work: { maxScore?: number | null; scale: ScoreScale }): number {
  return work.maxScore ?? (work.scale === "POINTS_5" ? 5 : 100);
}

export interface MockExamResult {
  id: string;
  title: string;
  subject: string | null;
  score: number | null;
  maxScore: number | null;
  scale: ScoreScale;
  checkedAt: string;
  description?: string | null;
  attachments?: string[];
  submittedAt?: string | null;
  createdAt?: string;
  feedback?: string | null;
  topics?: string[];
  criteria?: { id: string; title: string; maxPoints: number; awardedPoints: number | null }[];
}

export const specialWorkApi = {
  teacherList: () => api.get<SpecialWork[]>("/teacher/special-work").then((r) => r.data),
  studentList: () => api.get<SpecialWork[]>("/student/special-work").then((r) => r.data),
  mockExamHistory: () =>
    api.get<MockExamResult[]>("/student/special-work/mock-exam-history").then((r) => r.data),
  create: (data: {
    linkId: string;
    type: SpecialWorkType;
    scale: ScoreScale;
    title: string;
    subject?: string;
    description?: string;
    attachments?: string[];
    dueAt?: string;
    topics?: string[];
    criteria?: { title: string; maxPoints: number }[];
  }) => api.post<SpecialWork>("/teacher/special-work", data).then((r) => r.data),
  submit: (id: string, data: { submissionText?: string; submissionFiles?: string[] }) =>
    api.patch<SpecialWork>(`/student/special-work/${id}/submit`, data).then((r) => r.data),
  grade: (
    id: string,
    data: {
      score?: number;
      feedback?: string;
      criteria?: { id: string; awardedPoints: number; comment?: string }[];
    },
  ) => api.patch<SpecialWork>(`/teacher/special-work/${id}/grade`, data).then((r) => r.data),
  /** Комментарий к проверенной работе (у пробника из банка — единственное, что ставит учитель) */
  setFeedback: (id: string, feedback: string) =>
    api.patch<SpecialWork>(`/teacher/special-work/${id}/feedback`, { feedback }).then((r) => r.data),
  /** Критерии последней работы того же типа — чтобы не вбивать их заново */
  criteriaTemplate: (type: SpecialWorkType) =>
    api
      .get<{ title: string; maxPoints: number }[]>("/teacher/special-work/criteria-template", {
        params: { type },
      })
      .then((r) => r.data),
};

export interface FinanceLessonRow {
  lessonId: string;
  linkId: string;
  studentName: string;
  subject: string | null;
  startAt: string;
  rate: number | null;
  paidAmount: number | null;
  effectiveAmount: number;
  paymentNote: string | null;
}

export interface FinanceSummary {
  month: string;
  completedCount: number;
  cancelledCount: number;
  scheduledCount: number;
  earned: number;
  expected: number;
  averagePerLesson: number;
  activeStudents: number;
  perStudent: { studentName: string; lessons: number; earned: number }[];
}

export const financeApi = {
  report: (month?: string) =>
    api
      .get<{ summary: FinanceSummary; lessons: FinanceLessonRow[] }>("/teacher/finance", {
        params: month ? { month } : undefined,
      })
      .then((r) => r.data),
  setPayment: (lessonId: string, data: { paidAmount: number | null; paymentNote?: string }) =>
    api.patch(`/teacher/finance/lessons/${lessonId}/payment`, data).then((r) => r.data),
  setRate: (linkId: string, ratePerLesson: number | null) =>
    api.patch(`/teacher/finance/students/${linkId}/rate`, { ratePerLesson }).then((r) => r.data),
};

export interface RecurringSlot {
  id: string;
  linkId: string;
  weekday: number;
  startMinutes: number;
  durationMinutes: number;
  subject: string | null;
  meetingUrl: string | null;
}

export const slotsApi = {
  list: (linkId: string) => api.get<RecurringSlot[]>(`/teacher/students/${linkId}/slots`).then((r) => r.data),
  create: (
    linkId: string,
    data: {
      weekday: number;
      startMinutes: number;
      durationMinutes?: number;
      subject?: string;
      meetingUrl?: string;
    },
  ) =>
    api
      .post<{ slot: RecurringSlot; lessonsCreated: number }>(`/teacher/students/${linkId}/slots`, data)
      .then((r) => r.data),
  remove: (linkId: string, slotId: string) =>
    api.delete(`/teacher/students/${linkId}/slots/${slotId}`).then((r) => r.data),
  regenerate: (linkId: string) =>
    api.post<{ lessonsCreated: number }>(`/teacher/students/${linkId}/slots/regenerate`).then((r) => r.data),
};

export const chatApi = {
  conversations: () => api.get<Conversation[]>("/chat/conversations").then((r) => r.data),
  /** Страница истории: before — id самого старого из уже загруженных */
  messages: (conversationId: string, before?: string) =>
    api
      .get<{ messages: ChatMessage[]; nextCursor: string | null }>(
        `/chat/conversations/${conversationId}/messages`,
        { params: before ? { before } : undefined },
      )
      .then((r) => r.data),
  markRead: (conversationId: string) =>
    api.post(`/chat/conversations/${conversationId}/read`).then((r) => r.data),
  unread: () =>
    api.get<{ total: number; byConversation: Record<string, number> }>("/chat/unread").then((r) => r.data),
  createGroup: (data: { title: string; linkIds: string[] }) =>
    api.post<{ id: string }>("/chat/groups", data).then((r) => r.data),
  renameGroup: (id: string, title: string) => api.patch(`/chat/groups/${id}`, { title }).then((r) => r.data),
  addMembers: (id: string, linkIds: string[]) =>
    api.post(`/chat/groups/${id}/members`, { linkIds }).then((r) => r.data),
  removeMember: (id: string, userId: string) =>
    api.delete(`/chat/groups/${id}/members/${userId}`).then((r) => r.data),
  deleteGroup: (id: string) => api.delete(`/chat/groups/${id}`).then((r) => r.data),
};

// ──────────────────────────────────────────────
// Успеваемость ученика
// ──────────────────────────────────────────────

export interface TopicStat {
  topic: string;
  works: number;
  /** Средний процент от максимума по работам с этой темой */
  averagePercent: number;
}

export interface StudentStats {
  homework: {
    total: number;
    assigned: number;
    submitted: number;
    checked: number;
    overdue: number;
    /** Доля сданных в срок среди заданий со сроком, % */
    onTimeRate: number | null;
  };
  specialWork: {
    total: number;
    checked: number;
    waiting: number;
    overdue: number;
    averagePercent: number | null;
    bestPercent: number | null;
    /** Разница между последним и первым результатом, п.п. */
    deltaPercent: number | null;
  };
  lessons: { completed: number; cancelled: number; upcoming: number };
  /** Отсортированы по возрастанию процента: сверху — самые слабые темы */
  topics: TopicStat[];
  /** Темы из заданий, по которым ещё нет ни одной проверенной работы */
  untouchedTopics: string[];
  trend: {
    id: string;
    title: string;
    subject: string | null;
    type: SpecialWorkType;
    percent: number | null;
    score: number | null;
    maxScore: number;
    checkedAt: string;
  }[];
}

export const statsApi = {
  forLink: (linkId: string) => api.get<StudentStats>(`/teacher/links/${linkId}/stats`).then((r) => r.data),
  forStudent: () => api.get<StudentStats>("/student/stats").then((r) => r.data),
};

// ──────────────────────────────────────────────
// Уведомления
// ──────────────────────────────────────────────

export type NotificationKind =
  | "lesson"
  | "check"
  | "graded"
  /** срок подходит — ещё не просрочено */
  | "due"
  | "overdue"
  | "message";

export interface NotificationItem {
  id: string;
  kind: NotificationKind;
  title: string;
  body?: string;
  href: string;
  at: string;
  /** Требует действия, а не просто сообщает */
  actionable: boolean;
}

export const notificationsApi = {
  list: () => api.get<NotificationItem[]>("/notifications").then((r) => r.data),
};
