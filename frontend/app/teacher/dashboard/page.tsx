"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Video } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Sheet, SheetTitle, StatTile, Empty } from "@/components/surfaces";
import { specialWorkApi, homeworkApi, linksApi, profileApi, scheduleApi } from "@/lib/endpoints";

export default function TeacherDashboardPage() {
  const { data: profile } = useQuery({ queryKey: ["teacher-profile"], queryFn: profileApi.getTeacher });
  const { data: students } = useQuery({ queryKey: ["teacher-students"], queryFn: linksApi.myStudents });
  const { data: lessons } = useQuery({ queryKey: ["teacher-lessons"], queryFn: scheduleApi.teacherLessons });
  const { data: homework, isError: homeworkFailed } = useQuery({
    queryKey: ["teacher-homework"],
    queryFn: homeworkApi.teacherList,
  });

  // На дашборде — только сегодня и завтра. Постоянное расписание раскладывает
  // занятия на недели вперёд, и без этого окна список превращался в кашу.
  const now = new Date();
  const endOfTomorrow = new Date();
  endOfTomorrow.setDate(endOfTomorrow.getDate() + 1);
  endOfTomorrow.setHours(23, 59, 59, 999);

  const soon = lessons
    ?.filter((l) => {
      const start = new Date(l.startAt);
      return l.status === "SCHEDULED" && start > now && start <= endOfTomorrow;
    })
    .sort((a, b) => +new Date(a.startAt) - +new Date(b.startAt));

  const scheduledAhead = lessons?.filter((l) => l.status === "SCHEDULED" && new Date(l.startAt) > now);
  const extra = useQuery({ queryKey: ["teacher-special-work"], queryFn: specialWorkApi.teacherList });
  const toCheck =
    homework && extra.data
      ? [...homework, ...extra.data]
          .filter((h) => h.status === "SUBMITTED")
          .sort((x, y) => x.createdAt.localeCompare(y.createdAt))
      : undefined;
  const next = soon?.[0];

  const firstName = profile?.fullName?.split(" ")[0];

  return (
    <div>
      <PageHeader
        title={firstName ? `Здравствуйте, ${firstName}` : "Здравствуйте"}
        subtitle={
          next
            ? "Ближайшее занятие и всё, что ждёт проверки — ниже."
            : "На сегодня занятий нет. Хороший момент проверить работы."
        }
      />

      <div className="px-6 pb-10 md:px-10">
        {/* Главный акцент страницы — следующее занятие. Единственный
            тёмный блок на светлом поле, поэтому взгляд идёт сюда первым. */}
        {next && (
          <div className="hero-panel relative overflow-hidden rounded-[22px] p-6 md:p-7">
            <span className="absolute inset-y-0 left-0 w-1.5 bg-[var(--marker-yellow)]" />
            <p className="text-sm text-white/55">
              {new Date(next.startAt).toDateString() === now.toDateString() ? "Сегодня" : "Завтра"} в{" "}
              {new Date(next.startAt).toLocaleTimeString("ru-RU", {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
            <h2 className="mt-1.5 font-display text-2xl font-extrabold text-white md:text-[1.75rem]">
              {next.subject ?? "Занятие"}
              <span className="text-white/55"> · {next.link?.student?.fullName}</span>
            </h2>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              {next.meetingUrl && (
                <a
                  href={next.meetingUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--marker-yellow)] px-4 py-2.5 text-sm font-semibold text-[var(--ink-900)]"
                >
                  <Video size={16} />
                  Войти в занятие
                </a>
              )}
              <Link
                href="/teacher/schedule"
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-medium text-white hover:bg-white/15"
              >
                Расписание
                <ArrowUpRight size={15} />
              </Link>
            </div>
          </div>
        )}

        <div className={`dashboard-totals grid grid-cols-3 gap-2 sm:gap-4 ${next ? "mt-4" : ""}`}>
          <Link href="/teacher/students">
            <StatTile value={students?.length ?? 0} label="Учеников" tone="blue" />
          </Link>
          <Link href="/teacher/schedule">
            <StatTile value={scheduledAhead?.length ?? 0} label="Уроков впереди" tone="green" />
          </Link>
          <Link href="/teacher/review">
            <StatTile
              value={toCheck?.length ?? 0}
              label="На проверку"
              tone={toCheck?.length ? "coral" : "ink"}
            />
          </Link>
        </div>
        <div className="flex flex-wrap mt-4 gap-2">
          <Link className="quick-action" href="/teacher/homework/new">
            + Выдать ДЗ
          </Link>
          <Link className="tool-button bg-surface" href="/teacher/schedule/new">
            + Урок
          </Link>
          <Link className="tool-button bg-surface" href="/teacher/special-work/new">
            + Пробник
          </Link>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Sheet>
            <SheetTitle>Сегодня и завтра</SheetTitle>
            <ul className="mt-4 space-y-0">
              {soon?.map((lesson) => (
                <li
                  key={lesson.id}
                  className="flex items-baseline justify-between gap-4 border-b border-border-subtle py-2.5 text-sm last:border-0"
                >
                  <span className="min-w-0">
                    <span className="font-medium">{lesson.subject ?? "Занятие"}</span>
                    <Link className="text-primary" href={`/teacher/students/${lesson.linkId}`}>
                      {" "}
                      · {lesson.link?.student?.fullName}
                    </Link>
                  </span>
                  <span className="shrink-0 font-display font-bold tabular-nums">
                    {new Date(lesson.startAt).toLocaleTimeString("ru-RU", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </li>
              ))}
              {soon?.length === 0 && <Empty>На сегодня и завтра занятий нет.</Empty>}
            </ul>
          </Sheet>

          <Sheet accent={toCheck?.length ? "var(--marker-coral)" : undefined}>
            <SheetTitle>
              <Link href="/teacher/review">На проверку ↗</Link>
            </SheetTitle>
            {(homeworkFailed || extra.isError) && <p role="alert">Не удалось загрузить список работ</p>}
            <ul className="mt-4 space-y-0">
              {toCheck?.slice(0, 4).map((hw) => (
                <li
                  key={hw.id}
                  className="flex items-baseline justify-between gap-4 border-b border-border-subtle py-2.5 text-sm last:border-0"
                >
                  <Link
                    className="min-w-0 font-semibold text-primary hover:underline"
                    href={
                      "type" in hw
                        ? `/teacher/special-work?focus=${hw.id}`
                        : `/teacher/homework?focus=${hw.id}`
                    }
                  >
                    {hw.title} ↗
                  </Link>
                  <span className="max-w-[45%] text-text-muted">{hw.student?.fullName}</span>
                </li>
              ))}
              {toCheck && toCheck.length > 4 && (
                <li>
                  <Link href="/teacher/review" className="text-primary text-sm py-3 block">
                    Все работы · {toCheck.length} →
                  </Link>
                </li>
              )}
              {toCheck?.length === 0 && <Empty>Все работы проверены.</Empty>}
            </ul>
          </Sheet>
        </div>
      </div>
    </div>
  );
}
