export type Role = "TEACHER" | "STUDENT" | "PARENT" | "ADMIN";

export type TeacherStatus = "PENDING" | "APPROVED" | "DISMISSED";

export interface AuthUser {
  id: string;
  role: Role;
  email: string | null;
  /** Руководитель: у его аккаунта есть «Кабинет руководителя» */
  isAdmin?: boolean;
  /** Допуск преподавателя: ждёт подтверждения / работает / уволен */
  teacherStatus?: TeacherStatus | null;
  /** Имя и фото профиля — приходят с /auth/me */
  fullName?: string | null;
  avatarUrl?: string | null;
  /** Почта подтверждена по ссылке из письма */
  emailVerified?: boolean;
}

export interface TeacherProfile {
  id: string;
  fullName: string;
  bio?: string | null;
  subjects: string[];
  avatarUrl?: string | null;
}

export interface StudentProfile {
  id: string;
  /** null — ребёнок заведён без своего входа */
  userId?: string | null;
  fullName: string;
  grade?: string | null;
  avatarUrl?: string | null;
}

export interface TeacherStudentLink {
  id: string;
  ratePerLesson?: number | null;
  /** Сколько получает преподаватель за занятие (задаёт руководитель) */
  teacherPayPerLesson?: number | null;
  teacherId: string;
  studentId: string;
  status: "ACTIVE" | "PAUSED" | "ARCHIVED";
  createdAt: string;
  teacher?: TeacherProfile;
  student?: StudentProfile;
}

export interface Lesson {
  autoClose: boolean;
  autoCompletedAt: string | null;
  slotOccurrence: string | null;
  id: string;
  linkId: string;
  startAt: string;
  endAt: string;
  status: "SCHEDULED" | "COMPLETED" | "CANCELLED";
  subject?: string | null;
  attachments?: string[];
  meetingUrl?: string | null;
  teacher?: TeacherProfile;
  link?: TeacherStudentLink;
}

export interface Homework {
  training?: { id: string; score: number | null; maxScore: number } | null;
  id: string;
  teacherId: string;
  studentId: string;
  title: string;
  description?: string | null;
  attachments: string[];
  dueAt?: string | null;
  status: "ASSIGNED" | "SUBMITTED" | "CHECKED" | "OVERDUE";
  submissionText?: string | null;
  submissionFiles: string[];
  grade?: string | null;
  feedback?: string | null;
  /** Темы задания — по ним считаются пробелы в успеваемости */
  topics: string[];
  createdAt: string;
  teacher?: TeacherProfile;
  student?: StudentProfile;
}

export interface FileLibraryItem {
  id: string;
  linkId: string;
  title: string;
  fileUrl: string;
  /** Папка внутри библиотеки пары. null — файл лежит в корне */
  folder: string | null;
  uploadedBy: Role;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  text: string | null;
  /** Подписанная ссылка на файл — живёт несколько часов */
  attachmentUrl: string | null;
  createdAt: string;
  senderUserId: string | null;
  senderRole: Role;
  senderName: string;
}

export type ConversationType = "DIRECT" | "GROUP";

export interface ConversationMemberView {
  userId: string;
  role: Role;
  name: string;
}

/** Беседа в списке: личный диалог пары или группа преподавателя */
export interface Conversation {
  id: string;
  type: ConversationType;
  linkId: string | null;
  title: string;
  members: ConversationMemberView[];
  lastMessage: {
    text: string | null;
    hasAttachment: boolean;
    senderName: string;
    mine: boolean;
    createdAt: string;
  } | null;
  lastMessageAt: string;
  unreadCount: number;
  /** false — переписка только для чтения (занятия завершены) */
  canWrite: boolean;
  /** Управлять составом и названием может только преподаватель группы */
  canManage: boolean;
}
