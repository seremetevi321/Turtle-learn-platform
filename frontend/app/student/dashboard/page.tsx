"use client";

import Link from "next/link";
import { trainingsApi } from "@/lib/bank";
import { specialWorkApi } from "@/lib/endpoints";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Video, Flame, CheckCircle2 } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { PageHeader } from "@/components/page-header";
import { WeeklyCheckIn } from "@/components/weekly-check-in";
import { Sheet, SheetTitle } from "@/components/surfaces";
import { Turtle, TurtleEmpty } from "@/components/turtle";
import { homeworkApi, invitesApi, linksApi, profileApi, publicApi, scheduleApi } from "@/lib/endpoints";

export default function StudentDashboardPage() {
  const { data: profile } = useQuery({
    queryKey: ["student-profile"],
    queryFn: profileApi.getStudent,
  });
  const { data: teachers } = useQuery({
    queryKey: ["student-teachers"],
    queryFn: linksApi.myTeachers,
  });
  const { data: lessons } = useQuery({
    queryKey: ["student-lessons"],
    queryFn: scheduleApi.studentLessons,
  });
  const { data: homework, isError: homeworkFailed } = useQuery({
    queryKey: ["student-homework"],
    queryFn: homeworkApi.studentList,
  });

  const upcoming = lessons
    ?.filter((l) => l.status === "SCHEDULED" && new Date(l.startAt) > new Date())
    .sort((a, b) => +new Date(a.startAt) - +new Date(b.startAt));
  const nextLesson = upcoming?.[0];

  // Список на дашборде — только сегодня и завтра, иначе он тянется на недели
  const endOfTomorrow = new Date();
  endOfTomorrow.setDate(endOfTomorrow.getDate() + 1);
  endOfTomorrow.setHours(23, 59, 59, 999);
  const soon = upcoming?.filter((l) => new Date(l.startAt) <= endOfTomorrow);

  const pending = homework?.filter((h) => h.status === "ASSIGNED" || h.status === "OVERDUE");
  const extra = useQuery({ queryKey: ["student-special-work"], queryFn: specialWorkApi.studentList });
  const drills = useQuery({ queryKey: ["student-trainings"], queryFn: trainingsApi.studentList });
  const todo =
    pending && extra.data && drills.data
      ? [
          ...pending.map((w) => ({ ...w, href: "/student/homework?focus=" + w.id })),
          ...extra.data
            .filter((w) => w.status === "ASSIGNED" || w.status === "OVERDUE")
            .map((w) => ({ ...w, href: "/student/special-work?focus=" + w.id })),
          ...drills.data
            .filter((w) => w.status === "ASSIGNED")
            .map((w) => ({ ...w, href: "/student/trainings/" + w.id })),
        ].sort((a, b) => (a.dueAt ?? "z").localeCompare(b.dueAt ?? "z"))
      : undefined;
  const done = homework?.filter((h) => h.status === "CHECKED" || h.status === "SUBMITTED").length ?? 0;
  const total = homework?.length ?? 0;
  const completionRate = total > 0 ? Math.round((done / total) * 100) : 0;

  const minutesUntil = nextLesson
    ? Math.max(0, Math.round((+new Date(nextLesson.startAt) - +new Date()) / 60000))
    : null;

  const firstName = profile?.fullName?.split(" ")[0] ?? "";

  return (
    <div>
      <PageHeader
        title={firstName ? `Привет, ${firstName}` : "Привет"}
        subtitle="Что сегодня: ближайшее занятие и домашка, которая ждёт."
      />

      <div className="px-6 md:px-10 pb-4 empty:hidden">
        <WeeklyCheckIn />
      </div>

      <div className="px-6 md:px-10 pb-4 grid lg:grid-cols-3 gap-4">
        {/* Единственный тёмный блок на странице — ближайшее занятие.
            Это и есть «следующий шаг», всё остальное вокруг спокойнее. */}
        <div className="lg:col-span-2 hero-panel relative overflow-hidden rounded-[22px] p-6 md:p-7">
          <span className="absolute inset-y-0 left-0 w-1.5 bg-[var(--marker-yellow)]" />

          {/* Поза зависит от состояния: ждём занятие — машет, пусто — спит */}
          <Turtle
            pose={nextLesson ? "wave" : "sleep"}
            size={128}
            className="pointer-events-none absolute -bottom-2 right-3 hidden opacity-95 sm:block md:right-6"
          />

          {nextLesson ? (
            <>
              <p className="text-sm text-white/55">
                {minutesUntil !== null && minutesUntil < 180
                  ? `Начнётся через ${minutesUntil} мин`
                  : new Date(nextLesson.startAt).toLocaleString("ru-RU", {
                      day: "numeric",
                      month: "long",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
              </p>
              <h2 className="mt-1.5 max-w-[78%] font-display text-2xl md:text-[1.75rem] font-extrabold text-white">
                {nextLesson.subject ?? "Занятие"}
                <span className="text-white/55"> · {nextLesson.teacher?.fullName}</span>
              </h2>
              {nextLesson.meetingUrl && (
                <a
                  href={nextLesson.meetingUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[var(--marker-yellow)] px-4 py-2.5 text-sm font-semibold text-[var(--ink-900)]"
                >
                  <Video size={16} />
                  Войти в занятие
                </a>
              )}
            </>
          ) : (
            <>
              <p className="text-sm text-white/55">Расписание</p>
              <h2 className="mt-1.5 max-w-[70%] font-display text-xl md:text-2xl font-extrabold text-white">
                Занятий пока не запланировано
              </h2>
              <p className="mt-2 max-w-[70%] text-white/60 sm:max-w-sm">
                Как только преподаватель назначит урок, он появится здесь.
              </p>
            </>
          )}
        </div>

        {/* Прогресс по домашке — вторая по важности вещь для ученика.
            Черепаха лежит в разметке до карточки, поэтому карточка её
            перекрывает — получается, что она выглядывает из-за края. */}
        <div className="relative">
          {completionRate === 100 && total > 0 && (
            <Turtle pose="peek" size={62} className="pointer-events-none absolute -top-8 right-5" />
          )}
          <div className="sheet relative p-6">
            <p className="text-sm text-text-muted">Домашние задания</p>
            <p className="mt-2 font-display text-[2.6rem] font-extrabold leading-none text-primary">
              {completionRate}%
            </p>
            <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-surface-sunken">
              <div
                className="h-full rounded-full bg-[var(--pen-green)] animate-fill-bar"
                style={{ width: `${completionRate}%` }}
              />
            </div>
            {homeworkFailed ? (
              <p role="alert">Не удалось загрузить задания</p>
            ) : !pending ? (
              <p role="status" className="text-sm mt-3">
                Загружаем задания…
              </p>
            ) : pending.length > 0 ? (
              <a href="#todo" className="mt-3 flex items-center gap-1.5 text-sm text-coral">
                <Flame size={14} />
                Осталось сдать · {pending.length}
              </a>
            ) : (
              <p className="mt-3 flex items-center gap-1.5 text-sm text-mint">
                <CheckCircle2 size={14} />
                Всё сдано
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="px-6 md:px-10 pb-6 grid md:grid-cols-2 gap-4">
        <Sheet>
          <SheetTitle>Сегодня и завтра</SheetTitle>
          <ul className="mt-4 space-y-3">
            {soon?.map((lesson) => (
              <li
                key={lesson.id}
                className="text-sm flex justify-between border-b border-border-subtle pb-2 last:border-0"
              >
                <span>
                  {lesson.subject ?? "Занятие"} — {lesson.teacher?.fullName}
                </span>
                <span className="text-text-muted">
                  {new Date(lesson.startAt).toDateString() === new Date().toDateString()
                    ? "Сегодня"
                    : "Завтра"}{" "}
                  {new Date(lesson.startAt).toLocaleTimeString("ru-RU", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </li>
            ))}
            {(!soon || soon.length === 0) && (
              <TurtleEmpty
                pose="sleep"
                title="На сегодня и завтра пусто"
                hint="Можно выдохнуть — или заглянуть в домашку."
              />
            )}
          </ul>
        </Sheet>

        <Sheet accent={todo?.length ? "var(--marker-coral)" : undefined}>
          <SheetTitle>
            <span id="todo">Нужно сдать</span>
          </SheetTitle>
          <ul className="mt-4 space-y-3">
            {(homeworkFailed || extra.isError || drills.isError) && (
              <li role="alert">Не удалось загрузить список. Откройте раздел «Задания».</li>
            )}
            {todo?.map((hw) => (
              <li
                key={hw.id}
                className="text-sm flex justify-between border-b border-border-subtle pb-2 last:border-0"
              >
                <Link href={hw.href} className="text-primary font-semibold hover:underline mr-2">
                  {hw.title} ↗
                </Link>
                <span className="text-text-muted">
                  {hw.dueAt ? new Date(hw.dueAt).toLocaleDateString("ru-RU") : "без срока"}
                </span>
              </li>
            ))}
            {todo?.length === 0 && (
              <TurtleEmpty pose="love" title="Всё сдано" hint="Ни одного долга — красота." size={100} />
            )}
          </ul>
        </Sheet>
      </div>

      {teachers && teachers.length === 0 && (
        <div className="px-6 md:px-10 pb-10">
          <RedeemInviteCard />
        </div>
      )}

      {teachers && teachers.length > 0 && teachers[0].teacher?.id && (
        <div className="px-6 md:px-10 pb-10">
          <TeacherBioCard teacherId={teachers[0].teacher.id} linkId={teachers[0].id} />
        </div>
      )}
    </div>
  );
}

function RedeemInviteCard() {
  const queryClient = useQueryClient();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  const redeem = useMutation({
    mutationFn: () => invitesApi.redeem(code),
    onSuccess: () => {
      setCode("");
      setError(null);
      // после связи обновляем всё, что зависит от наличия преподавателя
      queryClient.invalidateQueries();
    },
    onError: (err: unknown) => {
      const message = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setError(
        Array.isArray(message)
          ? message.join(", ")
          : (message ?? "Не получилось применить код — попробуйте ещё раз"),
      );
    },
  });

  return (
    <div className="sheet max-w-xl p-6">
      <div className="flex items-start gap-4">
        <Turtle pose="sign" size={84} className="hidden shrink-0 sm:block" />
        <div>
          <h3 className="font-display font-semibold">У вас пока нет преподавателя</h3>
          <p className="mt-1 text-sm text-text-muted">
            Введите код приглашения, который дал преподаватель, — и расписание с домашними заданиями появится
            здесь.
          </p>
        </div>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (code.trim()) redeem.mutate();
        }}
        className="mt-4 flex flex-wrap gap-2"
      >
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="Например, KZ7PMQ3T"
          maxLength={12}
          className="flex-1 min-w-[180px] rounded-xl border border-border-subtle bg-surface px-4 py-2.5 text-sm tracking-[0.15em] uppercase focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
        <button
          type="submit"
          disabled={redeem.isPending || !code.trim()}
          className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60 transition-colors"
        >
          {redeem.isPending ? "Проверяем…" : "Применить"}
        </button>
      </form>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
    </div>
  );
}

function TeacherBioCard({ teacherId, linkId }: { teacherId: string; linkId: string }) {
  const queryClient = useQueryClient();
  const [confirmLeave, setConfirmLeave] = useState(false);
  const { data: teacher } = useQuery({
    queryKey: ["public-teacher", teacherId],
    queryFn: () => publicApi.getTeacher(teacherId),
  });

  // Ученик сам может перестать заниматься — раньше разорвать связь мог
  // только преподаватель, а прямой привязки ребёнка без согласия больше нет
  const leave = useMutation({
    mutationFn: () => linksApi.leave(linkId),
    onSuccess: () => void queryClient.invalidateQueries(),
  });

  if (!teacher) return null;

  return (
    <div className="sheet lift p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Ваш преподаватель</p>
      <div className="mt-3 flex items-start gap-4">
        <Avatar url={teacher.avatarUrl} seed={teacher.id} size={56} />
        <div>
          <h3 className="font-display font-semibold">{teacher.fullName}</h3>
          {teacher.subjects.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1.5">
              {teacher.subjects.map((s) => (
                <span
                  key={s}
                  className="rounded-full bg-primary/10 text-primary px-2.5 py-0.5 text-xs font-medium"
                >
                  {s}
                </span>
              ))}
            </div>
          )}
          {teacher.bio ? (
            <p className="mt-2 text-sm text-foreground/80">{teacher.bio}</p>
          ) : (
            <p className="mt-2 text-sm text-text-muted">Преподаватель пока не заполнил «о себе».</p>
          )}
        </div>
      </div>

      <div className="mt-4 border-t border-border-subtle pt-3 text-sm">
        {confirmLeave ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-text-muted">Перестать заниматься? История останется.</span>
            <button
              onClick={() => leave.mutate()}
              disabled={leave.isPending}
              className="rounded-lg bg-danger px-3 py-1 text-sm font-semibold text-white disabled:opacity-60"
            >
              Да
            </button>
            <button
              onClick={() => setConfirmLeave(false)}
              className="rounded-lg px-3 py-1 text-text-muted hover:bg-surface-muted"
            >
              Отмена
            </button>
          </div>
        ) : (
          <button onClick={() => setConfirmLeave(true)} className="text-text-muted hover:text-danger">
            Перестать заниматься с этим преподавателем
          </button>
        )}
      </div>
    </div>
  );
}
