"use client";

import {
  ContactRound,
  Home,
  Calendar,
  BookOpen,
  MessageCircle,
  Target,
  FolderOpen,
  Award,
  User,
  GraduationCap,
  PlayCircle,
  ListChecks,
  Presentation,
} from "lucide-react";
import { CabinetShell, type NavItem } from "@/components/cabinet-shell";
import { useRequireRole } from "@/lib/use-require-role";

const navItems: NavItem[] = [
  { href: "/student/dashboard", label: "Главная", icon: Home },
  { href: "/student/schedule", label: "Расписание", short: "Календарь", icon: Calendar },
  { href: "/student/boards", label: "Доски", icon: Presentation },
  { href: "/student/homework", label: "Домашние задания", short: "Домашки", icon: BookOpen },
  { href: "/student/trainings", label: "Тренировки", icon: ListChecks },
  {
    href: "/student/special-work",
    label: "Пробники и спецработы",
    short: "Пробники и работы",
    icon: GraduationCap,
  },
  { href: "/student/chats", label: "Сообщения", short: "Чаты", icon: MessageCircle },
  { href: "/student/goals", label: "Цели и прогресс", icon: Target },
  { href: "/student/library", label: "Материалы", icon: FolderOpen },
  { href: "/student/videos", label: "Видео-разборы", icon: PlayCircle },
  { href: "/student/achievements", label: "Достижения", icon: Award },
  { href: "/student/parent", label: "Родитель", icon: ContactRound },
  { href: "/student/profile", label: "Профиль", icon: User },
];

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  const ready = useRequireRole("STUDENT");
  if (!ready) return null;

  return (
    <CabinetShell navItems={navItems} roleLabel="Кабинет ученика">
      {children}
    </CabinetShell>
  );
}
