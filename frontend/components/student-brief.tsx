"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { CalendarPlus, MessageCircle, Presentation, BookOpen, GraduationCap } from "lucide-react";
import { homeworkApi, scheduleApi, specialWorkApi, workMaxScore } from "@/lib/endpoints";
import type { TeacherStudentLink } from "@/lib/types";
import { trainingsApi } from "@/lib/bank";
import { NumberAccuracy } from "./number-accuracy";
import { useExams } from "./exam-select";

export function StudentBrief({ link }: { link: TeacherStudentLink }) {
  const lessons = useQuery({ queryKey: ["teacher-lessons"], queryFn: scheduleApi.teacherLessons });
  const hw = useQuery({ queryKey: ["teacher-homework"], queryFn: homeworkApi.teacherList });
  const works = useQuery({ queryKey: ["teacher-special-work"], queryFn: specialWorkApi.teacherList });
  const stats = useQuery({
    queryKey: ["training-stats", link.id],
    queryFn: () => trainingsApi.teacherStats(link.id),
  });
  const exams = useExams();
  const next = lessons.data?.find(
    (l) => l.linkId === link.id && l.status === "SCHEDULED" && new Date(l.endAt) > new Date(),
  );
  const last = hw.data
    ?.filter((h) => h.studentId === link.studentId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const mocks = works.data
    ?.filter((w) => w.type === "MOCK_EXAM" && w.student?.id === link.studentId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const suffix = "?link=" + link.id;
  return (
    <section className="sheet mx-4 mb-5 p-4 md:mx-10 md:p-5 space-y-4">
      <div className="grid gap-3 md:grid-cols-2">
        <Link href="/teacher/schedule" className="tile p-4 bg-surface-muted">
          <p className="text-sm text-text-muted">Ближайшее занятие</p>
          <strong>
            {next
              ? new Date(next.startAt).toLocaleString("ru-RU", {
                  day: "numeric",
                  month: "long",
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : lessons.isError
                ? "Ошибка загрузки"
                : lessons.data
                  ? "Не назначено"
                  : "Загружаем…"}
          </strong>
          {next?.subject && <p>{next.subject}</p>}
        </Link>
        <Link
          href={last ? "/teacher/homework?focus=" + last.id : "/teacher/homework" + suffix}
          className="tile p-4 bg-surface-muted"
        >
          <p className="text-sm text-text-muted">Последнее домашнее задание</p>
          <strong>
            {last?.title ?? (hw.isError ? "Ошибка загрузки" : hw.data ? "Заданий пока нет" : "Загружаем…")}
          </strong>
          {last && (
            <p className="text-sm">
              {last.grade ??
                {
                  ASSIGNED: "Выдано",
                  SUBMITTED: "Ждёт проверки",
                  OVERDUE: "Срок прошёл",
                  CHECKED: "Проверено",
                }[last.status]}
            </p>
          )}
        </Link>
      </div>
      {link.status === "ACTIVE" && (
        <div className="flex flex-wrap gap-2">
          <Link className="quick-action" href={"/teacher/homework/new" + suffix}>
            <BookOpen size={16} />
            Дать задание
          </Link>
          <Link className="tool-button" href={"/teacher/special-work/new" + suffix}>
            <GraduationCap size={16} />
            Пробник
          </Link>
          <Link className="tool-button" href={"/teacher/schedule/new" + suffix}>
            <CalendarPlus size={16} />
            Назначить урок
          </Link>
          {link.student?.userId && (
            <Link className="tool-button" href={"/teacher/chats" + suffix}>
              <MessageCircle size={16} />
              Написать
            </Link>
          )}
          <Link className="tool-button" href={`/board/pair/${link.id}`}>
            <Presentation size={16} />
            Тетрадь
          </Link>
          <Link className="tool-button" href={`/teacher/boards?link=${link.id}`}>
            <Presentation size={16} />
            Все доски
          </Link>
        </div>
      )}
      <details>
        <summary className="py-2 font-semibold cursor-pointer">Пробники и точность по темам</summary>
        {works.isError && <p>Пробники не загрузились</p>}
        {mocks?.length === 0 && <p className="text-text-muted text-sm">Пробников пока нет.</p>}
        {mocks?.map((m) => (
          <Link
            className="flex gap-2 justify-between text-sm py-2 text-primary"
            key={m.id}
            href={"/teacher/special-work?focus=" + m.id}
          >
            <span>
              {new Date(m.createdAt).toLocaleDateString("ru-RU")} · {m.title}
            </span>
            <b>{m.score == null ? "Открыть" : m.score + " / " + workMaxScore(m)}</b>
          </Link>
        ))}
        {stats.isError && <p>Не удалось загрузить статистику</p>}
        {exams.data?.map((e) => {
          const rows = stats.data?.filter((s) => s.examCode === e.code);
          return rows?.length ? (
            <div key={e.code} className="mt-4">
              <h3 className="font-bold mb-2">{e.title}</h3>
              <NumberAccuracy stats={rows} exam={e} />
            </div>
          ) : null;
        })}
      </details>
    </section>
  );
}
