"use client";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Search, X, CircleHelp, ArrowUpRight } from "lucide-react";
import { homeworkApi, linksApi, specialWorkApi } from "@/lib/endpoints";
import { adminApi } from "@/lib/admin";
import { api } from "@/lib/api";
import { Turtle } from "./turtle";
import type { NavItem } from "./cabinet-shell";

export function RouteContent({ children }: { children: React.ReactNode }) {
  const params = useSearchParams(),
    path = usePathname();
  const scope = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const id = params.get("focus"),
      root = scope.current;
    if (!id || !root) return;
    const observer = new MutationObserver(find);
    function find() {
      const target = document.getElementById("work-" + id);
      if (!target || !root?.contains(target)) return;
      observer.disconnect();
      target.dataset.located = "true";
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "start" });
    }
    observer.observe(root, { childList: true, subtree: true });
    find();
    const timer = setTimeout(() => observer.disconnect(), 12000);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [params, path]);
  return (
    <div className="flex-1 min-w-0" key={path + params.toString()} ref={scope}>
      {children}
    </div>
  );
}

const guide = {
  teacher: [
    ["students", "Добавьте ученика", "Скопируйте приглашение и отправьте его ученику."],
    ["schedule", "Назначьте урок", "Выберите дату или настройте повторение в карточке ученика."],
    ["homework", "Выдайте домашнее задание", "Добавьте своё условие или соберите вариант из банка."],
  ],
  student: [
    ["dashboard", "Найдите преподавателя", "Введите код приглашения на главной."],
    ["schedule", "Проверьте расписание", "Здесь вы найдёте время и ссылку на урок."],
    ["parent", "Покажите отчёт родителям", "Посмотрите результаты, проведённые занятия и оплаты."],
    ["homework", "Откройте задания", "Отправьте решение, а затем посмотрите оценку и разбор."],
  ],
  admin: [
    ["requests", "Проверьте заявки", "Подтвердите преподавателей и настройте ставки."],
    ["signals", "Что требует внимания", "Узнайте, кому нужна помощь."],
    ["finance", "Сверьте расчёты", "Проверьте оплаты учеников и выплаты преподавателям."],
  ],
};
export function Tools({ items, uid }: { items: NavItem[]; uid: string }) {
  const role = items[0].href.split("/")[1] as keyof typeof guide;
  const path = usePathname();
  const key = "tl-guide-v1-" + role + uid;
  const [show, setShow] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  function search() {
    setOpen(true);
    dialog.current?.showModal();
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        (e.metaKey || e.ctrlKey) &&
        (e.key.toLowerCase() === "k" || e.code === "KeyK") &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        search();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  useEffect(() => {
    if (path !== items[0].href || !uid) return;
    const timer = setTimeout(() => {
      try {
        if (!localStorage.getItem(key)) {
          setShow(true);
          localStorage.setItem(key, "1");
        }
      } catch {}
    }, 0);
    return () => clearTimeout(timer);
  }, [key, uid, path, items]);
  function close() {
    setShow(false);
    try {
      localStorage.setItem(key, "1");
    } catch {}
  }
  return (
    <>
      <button className="tool-button md:mr-auto" aria-label="Поиск по кабинету" onClick={search}>
        <Search size={18} />
        <span className="hidden md:inline">Поиск</span>
        <kbd className="hidden lg:inline text-xs opacity-70">Ctrl / ⌘ K</kbd>
      </button>
      <button
        aria-expanded={show}
        aria-label="Как начать"
        className="tool-button"
        onClick={() => (show ? close() : setShow(true))}
      >
        <CircleHelp size={19} />
      </button>
      {show && (
        <section className="basis-full order-last sheet p-3 sm:p-4 my-1">
          <div className="flex items-center justify-between gap-2">
            {role === "student" && <Turtle pose="point" size={44} />}
            <h2 className="font-display font-bold mr-auto text-lg">С чего начать</h2>
            <button className="tool-button" onClick={close} aria-label="Скрыть подсказки">
              <X size={18} />
            </button>
          </div>
          <div className="grid sm:gap-2 lg:grid-cols-3">
            {guide[role].map(([page, title, desc], i) => (
              <Link
                className="tile p-2 sm:p-3 hover:bg-surface-muted"
                key={page}
                href={
                  items.find((i) => i.href.endsWith("/" + page))?.create?.href ??
                  items.find((i) => i.href.endsWith("/" + page))!.href
                }
                onClick={close}
              >
                <b className="text-sm">
                  <span className="text-primary mr-1">{i + 1}.</span> {title}
                </b>
                <p className="hidden sm:block text-sm text-text-muted">{desc}</p>
              </Link>
            ))}
          </div>
        </section>
      )}
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        aria-label="Поиск по кабинету"
        className="sheet mx-auto mt-[9dvh] w-[94vw] max-w-xl max-h-[76dvh] text-inherit backdrop:bg-black/40"
      >
        {open && <Results items={items} role={role} close={() => dialog.current?.close()} />}
      </dialog>
    </>
  );
}
function Results({ items, role, close }: { items: NavItem[]; role: keyof typeof guide; close: () => void }) {
  const [input, setInput] = useState(""),
    [term, setTerm] = useState("");
  const q = input.toLocaleLowerCase().trim();
  const enabled = q.length > 1,
    teacher = role === "teacher",
    admin = role === "admin";
  useEffect(() => {
    const t = setTimeout(() => setTerm(q), 280);
    return () => clearTimeout(t);
  }, [q]);
  const common = { enabled: enabled && !admin, staleTime: 30000 };
  const links = useQuery({
    ...common,
    queryKey: [teacher ? "teacher-students" : "student-teachers"],
    queryFn: teacher ? linksApi.myStudents : linksApi.myTeachers,
  });
  const hw = useQuery({
    ...common,
    queryKey: [role + "-homework"],
    queryFn: teacher ? homeworkApi.teacherList : homeworkApi.studentList,
  });
  const special = useQuery({
    ...common,
    queryKey: [role + "-special-work"],
    queryFn: teacher ? specialWorkApi.teacherList : specialWorkApi.studentList,
  });
  const files = useQuery({
    ...common,
    enabled: common.enabled && term === q,
    queryKey: ["search-files", term],
    queryFn: ({ signal }) =>
      api
        .get<{ id: string; title: string; linkId: string; folder: string | null }[]>("/files/search", {
          params: { q: term },
          signal,
        })
        .then((r) => r.data),
  });
  const people = useQuery({
    enabled: admin && enabled,
    queryKey: ["admin-search"],
    queryFn: async () => {
      const [teachers, students] = await Promise.all([adminApi.teachers(), adminApi.students()]);
      return [
        ...teachers.map((p) => ({
          label: p.fullName,
          href: "/admin/teachers/" + p.id,
          type: "Преподаватель",
        })),
        ...students.map((p) => ({ label: p.fullName, href: "/admin/students/" + p.id, type: "Ученик" })),
      ];
    },
    staleTime: 30000,
  });
  const matches = (s: string) => s.toLocaleLowerCase().includes(q);
  const hits = items
    .filter((i) => matches(i.label))
    .map((i) => ({ label: i.label, href: i.href, type: "Раздел" }));
  if (teacher)
    for (const item of items)
      if (item.create && matches(item.create.label)) hits.push({ ...item.create, type: "Быстрое действие" });
  if (enabled) {
    if (admin) hits.push(...(people.data ?? []).filter((p) => matches(p.label)));
    else {
      for (const l of links.data ?? []) {
        const name = (teacher ? l.student : l.teacher)?.fullName;
        if (name && matches(name))
          hits.push({
            label: name,
            type: teacher ? "Ученик" : "Чат с преподавателем",
            href: teacher ? "/teacher/students/" + l.id : "/student/chats?link=" + l.id,
          });
      }
      for (const row of [...(hw.data ?? []), ...(special.data ?? [])]) {
        const label = [row.title, (teacher ? row.student : row.teacher)?.fullName]
          .filter(Boolean)
          .join(" · ");
        if (matches(label) || row.topics?.some(matches))
          hits.push({
            label,
            href:
              "type" in row
                ? teacher
                  ? `/teacher/special-work?focus=${row.id}`
                  : `/student/special-work?focus=${row.id}`
                : teacher
                  ? `/teacher/homework?focus=${row.id}`
                  : `/student/homework?focus=${row.id}`,
            type: "type" in row ? "Спецработа" : "Домашнее задание",
          });
      }
      if (term === q)
        for (const f of files.data ?? [])
          hits.push({
            label: f.title,
            type: f.folder || "Материал",
            href: teacher
              ? `/teacher/library?link=${f.linkId}&focus=${f.id}`
              : `/student/library?link=${f.linkId}&focus=${f.id}`,
          });
    }
  }
  const queries = admin ? [people] : [links, hw, special, files];
  const busy = enabled && (queries.some((s) => s.isFetching) || (!admin && term !== q));
  return (
    <div className="p-3">
      <div className="sticky top-0 bg-surface flex items-center gap-2 pb-2">
        <Search size={18} />
        <input
          autoFocus
          aria-label="Поисковый запрос"
          maxLength={100}
          className="py-2 min-w-0 flex-1 text-base"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={admin ? "Люди и разделы" : "Люди, задания, материалы"}
        />
        <button className="tool-button" onClick={close} aria-label="Закрыть">
          <X size={18} />
        </button>
      </div>
      <p role="status" className="p-2 text-sm text-text-muted">
        {busy
          ? "Ищем…"
          : !enabled
            ? "Введите от двух символов для поиска по данным"
            : queries.some((s) => s.isError)
              ? "Часть результатов недоступна"
              : !hits.length
                ? "Ничего не найдено. Попробуйте другое слово."
                : `Найдено: ${hits.length}`}
      </p>
      {hits.map((hit) => (
        <Link
          className="flex gap-2 items-center hover:bg-surface-muted p-3 rounded-xl text-sm"
          key={hit.href}
          href={hit.href}
          onClick={close}
        >
          <span className="mr-auto break-words min-w-0">
            {hit.label}
            <small className="block text-text-muted">{hit.type}</small>
          </span>
          <ArrowUpRight size={16} />
        </Link>
      ))}
    </div>
  );
}
