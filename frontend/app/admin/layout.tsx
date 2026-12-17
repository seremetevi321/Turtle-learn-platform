"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  UserPlus,
  ArrowDownLeft,
  ArrowUpRight,
  History,
  BadgeAlert,
  Gauge,
  GraduationCap,
  LayoutTemplate,
  MessagesSquare,
  Users,
  Wallet,
} from "lucide-react";
import { CabinetShell, type NavItem } from "@/components/cabinet-shell";
import { useAuthStore } from "@/lib/store";
import { useMeQuery } from "@/lib/use-me";

const navItems: NavItem[] = [
  { href: "/admin", label: "Сводка", icon: Gauge },
  { href: "/admin/requests", label: "Заявки", icon: UserPlus },
  { href: "/admin/teachers", label: "Репетиторы", icon: Users },
  { href: "/admin/students", label: "Ученики", icon: GraduationCap },
  { href: "/admin/finance", label: "Отчёт за месяц", icon: Wallet, section: "Финансы" },
  { href: "/admin/finance/payments", label: "Оплаты учеников", icon: ArrowDownLeft },
  { href: "/admin/finance/payouts", label: "Выплаты", icon: ArrowUpRight },
  { href: "/admin/finance/history", label: "История операций", icon: History },
  { href: "/admin/signals", label: "Требуют внимания", icon: BadgeAlert, section: "Контроль" },
  { href: "/admin/chats", label: "Переписка", icon: MessagesSquare },
  { href: "/admin/showcase", label: "Витрина", icon: LayoutTemplate },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const { fresh, settled } = useMeQuery(true);

  // Доступ проверяет сервер на каждом запросе; здесь — только чтобы не
  // показывать пустой кабинет тому, у кого его нет. Решаем по свежему ответу
  // сервера, а не по сохранённой сессии: доступ могли выдать уже после входа
  useEffect(() => {
    const t = setTimeout(() => {
      if (!user) router.replace("/login");
      else if (settled && !fresh?.isAdmin) router.replace("/");
    }, 0);
    return () => clearTimeout(t);
  }, [user, fresh, settled, router]);

  if (!user || !fresh?.isAdmin) return null;

  const items =
    user.role === "TEACHER"
      ? [...navItems, { href: "/teacher/dashboard", label: "Кабинет преподавателя", icon: ArrowLeft }]
      : navItems;

  return (
    <CabinetShell navItems={items} roleLabel="Кабинет руководителя">
      {children}
    </CabinetShell>
  );
}
