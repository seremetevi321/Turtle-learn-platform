"use client";

import {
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
  { href: "/teacher/students", label: "Ученики", icon: Users },
  { href: "/teacher/schedule", label: "Расписание", short: "Календарь", icon: Calendar },
  { href: "/teacher/homework", label: "Домашние задания", short: "Домашки", icon: BookOpen },
  {
    href: "/teacher/special-work",
    label: "Пробники и спецработы",
    short: "Пробники и работы",
    icon: GraduationCap,
  },
  { href: "/teacher/trainings", label: "Тренировки", icon: ListChecks },
  { href: "/teacher/bank", label: "Банк заданий", icon: Library },
  { href: "/teacher/chats", label: "Сообщения", short: "Чаты", icon: MessageCircle },
  { href: "/teacher/boards", label: "Доски", icon: Presentation },
  { href: "/teacher/library", label: "Материалы", icon: FolderOpen },
  { href: "/teacher/videos", label: "Видео-разборы", icon: Video },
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
