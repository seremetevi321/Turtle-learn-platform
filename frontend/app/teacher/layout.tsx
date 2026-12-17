"use client";

import {
  ClipboardCheck,
  Presentation,
  LayoutDashboard,
  Users,
  Calendar,
  BookOpen,
  GraduationCap,
  MessageCircle,
  FolderOpen,
  Video,
  Wallet,
  User,
  Library,
  ListChecks,
  Building2,
} from "lucide-react";
import { CabinetShell, type NavItem } from "@/components/cabinet-shell";
import { useRequireRole } from "@/lib/use-require-role";
import { useMe } from "@/lib/use-me";
import { useAuthStore } from "@/lib/store";
import { PendingApproval } from "@/components/pending-approval";

const navItems: NavItem[] = [
  { href: "/teacher/dashboard", label: "Главная", icon: LayoutDashboard },
  {
    href: "/teacher/schedule",
    label: "Расписание",
    short: "Календарь",
    icon: Calendar,
    create: { href: "/teacher/schedule/new", label: "Назначить урок" },
  },
  { href: "/teacher/boards", label: "Доски", icon: Presentation },
  {
    href: "/teacher/students",
    label: "Ученики",
    icon: Users,
    create: { href: "/teacher/students/invite", label: "Пригласить ученика" },
  },
  { href: "/teacher/chats", label: "Сообщения", short: "Чаты", icon: MessageCircle },
  {
    href: "/teacher/homework",
    label: "Домашние задания",
    short: "Домашки",
    icon: BookOpen,
    section: "Работы",
    create: { href: "/teacher/homework/new", label: "Выдать ДЗ" },
  },
  {
    href: "/teacher/special-work",
    label: "Пробники",
    icon: GraduationCap,
    create: { href: "/teacher/special-work/new", label: "Выдать пробник" },
  },
  {
    href: "/teacher/trainings",
    label: "Тренировки",
    icon: ListChecks,
    create: { href: "/teacher/trainings/new", label: "Дать тренировку" },
  },
  { href: "/teacher/review", label: "На проверку", icon: ClipboardCheck },
  { href: "/teacher/bank", label: "Банк заданий", icon: Library, section: "Ресурсы" },
  { href: "/teacher/library", label: "Материалы", icon: FolderOpen },
  {
    href: "/teacher/videos",
    label: "Видеоразборы",
    icon: Video,
    create: { href: "/teacher/videos/new", label: "Добавить видео" },
  },
  { href: "/teacher/finance", label: "Финансы", icon: Wallet },
  { href: "/teacher/profile", label: "Профиль", icon: User },
];

export default function TeacherLayout({ children }: { children: React.ReactNode }) {
  const ready = useRequireRole("TEACHER");
  // Пока аккаунт ждёт подтверждения — перепроверяем, чтобы экран открылся сам
  const waiting = useAuthStore((s) => s.user?.teacherStatus === "PENDING");
  const me = useMe(ready, waiting ? 20_000 : undefined);
  if (!ready) return null;
  if (me?.teacherStatus === "PENDING") return <PendingApproval />;
  if (me?.teacherStatus === "DISMISSED") return <PendingApproval dismissed />;

  const items = me?.isAdmin
    ? [...navItems, { href: "/admin", label: "Кабинет руководителя", icon: Building2 }]
    : navItems;

  return (
    <CabinetShell navItems={items} roleLabel="Кабинет преподавателя">
      {children}
    </CabinetShell>
  );
}
