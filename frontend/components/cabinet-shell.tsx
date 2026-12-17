"use client";

import { useQuery } from "@tanstack/react-query";
import type { StudentTraining } from "@/lib/bank";
import { Tools, RouteContent } from "./cabinet-tools";
import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Plus, LogOut, Menu, Moon, Sun, X, type LucideIcon } from "lucide-react";
import { Logo } from "@/components/logo";
import { NotificationsBell } from "@/components/notifications-bell";
import { useAuthStore } from "@/lib/store";
import { signOut } from "@/lib/api";
import { closeChatSocket } from "@/lib/chat-socket";
import { Avatar } from "@/components/avatar";
import { EmailVerifyBanner } from "@/components/email-verify-banner";
import { useMe } from "@/lib/use-me";
import { useTheme } from "@/lib/use-theme";

/** На телефоне внизу помещается четыре раздела и кнопка «Ещё» */
const MOBILE_VISIBLE = 4;

export interface NavItem {
  href: string;
  label: string;
  /** Короткая подпись для нижней панели на телефоне */
  short?: string;
  section?: string;
  create?: { href: string; label: string };
  icon: LucideIcon;
}

export function CabinetShell({
  navItems,
  roleLabel,
  subtitle,
  children,
}: {
  navItems: NavItem[];
  roleLabel: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const me = useMe(!!user);
  const { isDark, toggle } = useTheme();
  const [moreOpen, setMoreOpen] = useState(false);
  const menu = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (moreOpen) menu.current?.showModal();
    else menu.current?.close();
  }, [moreOpen]);
  const logout = () => {
    closeChatSocket();
    void signOut().then(() => router.replace("/login"));
  };
  // Активен самый длинный подходящий пункт: «/admin» не горит на «/admin/teachers»
  // У трёх видов работ общий бланк. Берём родителя из того же кэша,
  // который наполняет страница решения, без дополнительного запроса.
  const sheetId = pathname.match(/^\/student\/trainings\/([^/]+)$/)?.[1];
  const { data: sheet } = useQuery<StudentTraining>({
    queryKey: ["student-training", sheetId],
    enabled: false,
  });
  const activeHref = sheet?.homeworkId
    ? "/student/homework"
    : sheet?.specialWorkId
      ? "/student/special-work"
      : navItems
          .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
          .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  const root = "/" + navItems[0].href.split("/")[1];
  const switcher = navItems.find((i) => !i.href.startsWith(root));
  const staff = root !== "/student";
  const sections = staff
    ? []
    : [
        { label: "Задания", pages: ["homework", "trainings", "special-work", "bank"] },
        { label: "Библиотека", pages: ["library", "videos", "boards"] },
        { label: "Прогресс", pages: ["goals", "achievements"] },
      ].map((section) => ({
        ...section,
        tabs: section.pages.flatMap((p) => navItems.filter((i) => i.href === root + "/" + p)),
      }));
  const current = sections.find((g) => g.tabs.some((i) => i.href === activeHref));
  const selected = current?.tabs[0]?.href ?? activeHref;
  const primary = navItems
    .filter((i) => i !== switcher && !sections.some((g) => g.tabs.slice(1).includes(i)))
    .map((i) => {
      const group = sections.find((g) => g.tabs[0] === i);
      return group ? { ...i, label: group.label, short: group.label } : i;
    });
  const mobile =
    root === "/admin"
      ? primary.slice(0, MOBILE_VISIBLE)
      : ["dashboard", "schedule", "homework", "chats"].flatMap((p) =>
          primary.filter((i) => i.href === root + "/" + p),
        );
  const extras = primary.filter((i) => !mobile.includes(i));
  return (
    <div className="flex-1 flex flex-col md:flex-row">
      {/* Чернильная панель: инструмент визуально отделён от рабочего поля */}
      <aside
        className="ink-panel sticky top-0 h-dvh overflow-y-auto hidden md:flex md:w-[224px] lg:w-[264px] shrink-0 flex-col"
        data-staff={staff || undefined}
      >
        <Link href="/" className="flex items-center px-5 pt-6 pb-1">
          <Logo height={staff ? 38 : 56} onDark />
        </Link>

        {staff ? (
          <span className="sr-only">{roleLabel}</span>
        ) : (
          <p className="px-6 pt-5 pb-2 text-xs font-semibold text-white/40">{roleLabel}</p>
        )}

        <nav aria-label={roleLabel} className="flex-1 px-3 space-y-0.5">
          {staff ? (
            primary.map((item) => (
              <div key={item.href}>
                {item.section && <p className="nav-section">{item.section}</p>}
                <div
                  className="staff-link"
                  data-separate={item.href === "/teacher/finance"}
                  data-current={selected === item.href}
                >
                  <Link
                    href={item.href}
                    aria-current={selected === item.href ? "page" : undefined}
                    className="flex flex-1 items-center gap-2.5 min-w-0 px-3"
                  >
                    <item.icon size={17} className="shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                  {item.create && (
                    <Link
                      className="nav-create"
                      href={item.create.href}
                      title={item.create.label}
                      aria-label={item.create.label}
                    >
                      <Plus size={16} />
                    </Link>
                  )}
                </div>
              </div>
            ))
          ) : (
            <>
              {primary.map((item) => {
                const active = item.href === selected;
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm transition-colors ${
                      active
                        ? "bg-white/10 font-semibold text-white"
                        : "text-white/65 hover:bg-white/[0.06] hover:text-white"
                    }`}
                  >
                    {/* Маркерная засечка у активного пункта вместо сплошной заливки */}
                    {active && (
                      <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r bg-[var(--marker-yellow)]" />
                    )}
                    <Icon size={18} strokeWidth={2} />
                    {item.label}
                  </Link>
                );
              })}
            </>
          )}
        </nav>

        {user && (
          <div className="m-3 flex items-center gap-3 rounded-2xl bg-white/[0.07] p-3">
            <Avatar url={me?.avatarUrl} seed={user.id} size={40} className="bg-white/10" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">{me?.fullName ?? user.email}</p>
              <p className="truncate text-xs text-white/50">{subtitle ?? (me?.fullName ? user.email : "")}</p>
            </div>
            <button
              onClick={logout}
              aria-label="Выйти"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white/50 transition-colors hover:bg-white/10 hover:text-[var(--pen-red)]"
            >
              <LogOut size={16} />
            </button>
          </div>
        )}
      </aside>

      <div className="paper-grid min-w-0 flex-1 flex flex-col pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
        <header className="relative z-10 flex flex-wrap items-center gap-0.5 sm:gap-2 border-b border-border-subtle bg-surface/80 px-2 py-2 backdrop-blur-sm md:px-6">
          {switcher ? (
            <Link
              href={switcher.href}
              aria-label={switcher.label}
              title={switcher.label}
              className="tool-button mr-auto text-primary"
            >
              <switcher.icon size={16} />
              <span className="md:hidden">{root === "/admin" ? "Уроки" : "Школа"}</span>
              <span className="hidden md:inline">{root === "/admin" ? "Преподаватель" : "Руководитель"}</span>
            </Link>
          ) : (
            <Logo height={28} className="md:hidden mr-auto" />
          )}
          <Tools key={pathname} items={navItems} uid={user?.id ?? ""} />
          <NotificationsBell />
          <button
            onClick={toggle}
            aria-label={isDark ? "Включить светлую тему" : "Включить тёмную тему"}
            className="grid h-10 w-10 place-items-center rounded-xl transition-colors hover:bg-surface-muted"
          >
            {isDark ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </header>
        <EmailVerifyBanner me={me} />

        {current && (
          <nav
            aria-label={current.label}
            className="flex flex-wrap gap-1 border-b border-border-subtle bg-surface px-2 py-1 md:px-6"
          >
            {current.tabs.map((item) => (
              <Link
                className="tab-link"
                key={item.href}
                href={item.href}
                aria-current={activeHref === item.href ? "page" : undefined}
              >
                <item.icon size={16} />
                {item.short ?? item.label}
              </Link>
            ))}
          </nav>
        )}
        <Suspense
          fallback={
            <p role="status" className="p-6">
              Загружаем…
            </p>
          }
        >
          <RouteContent>{children}</RouteContent>
        </Suspense>
      </div>

      {/* Мобильная панель — тоже чернильная, чтобы чувство «инструмента» сохранялось.
          Разделов больше, чем помещается, поэтому остальные — под «Ещё» */}
      <nav className="ink-panel fixed inset-x-0 bottom-0 z-20 flex pb-[env(safe-area-inset-bottom)] md:hidden">
        {mobile.map((item) => {
          const active = item.href === selected;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium ${
                active ? "text-[var(--marker-yellow)]" : "text-white/55"
              }`}
            >
              <Icon size={20} />
              <span className="max-w-full truncate">{item.short ?? item.label}</span>
            </Link>
          );
        })}
        <button
          onClick={() => setMoreOpen(true)}
          aria-expanded={moreOpen}
          className={`flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium ${
            extras.some((i) => i.href === selected) ? "text-[var(--marker-yellow)]" : "text-white/55"
          }`}
        >
          <Menu size={20} />
          Ещё
        </button>
      </nav>

      <dialog
        ref={menu}
        onCancel={() => setMoreOpen(false)}
        aria-label="Все разделы"
        className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-transparent p-0 backdrop:bg-transparent"
      >
        <button
          className="absolute inset-0 bg-black/40"
          aria-label="Закрыть"
          onClick={() => setMoreOpen(false)}
        />
        <div className="ink-panel absolute inset-x-0 bottom-0 max-h-[92dvh] overflow-y-auto rounded-t-3xl px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm min-w-0 truncate font-semibold text-white">{me?.fullName ?? user?.email}</p>
            <button
              onClick={() => setMoreOpen(false)}
              aria-label="Закрыть"
              className="grid h-9 w-9 place-items-center rounded-xl text-white/60 hover:bg-white/10"
            >
              <X size={18} />
            </button>
          </div>
          {root === "/teacher" && (
            <div className="grid grid-cols-2 gap-2 mb-4">
              {primary
                .flatMap((i) =>
                  i.create &&
                  [
                    "/teacher/homework",
                    "/teacher/special-work",
                    "/teacher/schedule",
                    "/teacher/trainings",
                  ].includes(i.href)
                    ? [i.create]
                    : [],
                )
                .map((action) => (
                  <Link
                    className="inline-flex items-center gap-1 justify-center bg-white/10 text-[var(--marker-yellow)] font-semibold rounded-xl py-3 text-sm"
                    href={action.href}
                    key={action.href}
                    onClick={() => setMoreOpen(false)}
                  >
                    <Plus size={16} />
                    {action.label}
                  </Link>
                ))}
            </div>
          )}
          <div className="grid grid-cols-3 gap-2">
            {extras.map((item) => {
              const active = item.href === selected;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setMoreOpen(false)}
                  className={`flex flex-col items-center gap-1.5 rounded-2xl px-2 py-3 text-center text-xs font-medium ${
                    active ? "bg-white/10 text-[var(--marker-yellow)]" : "text-white/75 hover:bg-white/[0.06]"
                  }`}
                >
                  <Icon size={20} />
                  {item.label}
                </Link>
              );
            })}
          </div>
          <button
            onClick={logout}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-white/[0.06] py-3 text-sm font-semibold text-white/75 hover:text-[var(--pen-red)]"
          >
            <LogOut size={16} /> Выйти из аккаунта
          </button>
        </div>
      </dialog>
    </div>
  );
}
