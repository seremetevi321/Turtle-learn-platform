import Link from "next/link";
import { CalendarDays, BookOpenCheck, FolderOpen, LineChart } from "lucide-react";
import { Logo } from "@/components/logo";
import { ShowcaseCardView } from "@/components/showcase-card";
import { getShowcase } from "@/lib/showcase-public";

/**
 * Витрина. Главный приём — «разворот тетради»: тёмный чернильный блок слева
 * с тем, ради чего платформа существует, и светлая страница справа, где видно
 * настоящий кусок интерфейса. Вместо абстрактной иллюстрации — то, что человек
 * реально увидит, войдя внутрь.
 */

const capabilities = [
  {
    icon: CalendarDays,
    title: "Расписание, которое не теряется",
    text: "Постоянные занятия раскладываются сами на недели вперёд. Ученик видит то же самое, что и преподаватель.",
  },
  {
    icon: BookOpenCheck,
    title: "Домашка с историей",
    text: "Задание, файл с условием, ответ ученика и проверка — в одной карточке. Ничего не тонет в переписке.",
  },
  {
    icon: LineChart,
    title: "Прогресс в баллах",
    text: "Пробники складываются в график: видно, насколько ученик уже дотянул до нужного балла.",
  },
  {
    icon: FolderOpen,
    title: "Общая папка материалов",
    text: "Конспекты и разборы копятся у каждой пары преподаватель-ученик и остаются под рукой.",
  },
];

/** Витрина обновляется раз в минуту: руководитель поправил карточку — скоро она на сайте */
export const revalidate = 60;

export default async function LandingPage() {
  const teachers = await getShowcase();
  return (
    <main className="flex-1">
      <section className="mx-auto grid max-w-6xl items-stretch gap-6 px-5 py-8 sm:px-6 md:grid-cols-[1.05fr_1fr] md:py-16">
        <div className="hero-panel relative overflow-hidden rounded-[26px] p-6 sm:p-8 md:p-11">
          <span className="absolute inset-y-0 left-0 w-1.5 bg-[var(--marker-yellow)]" />

          <Logo height={66} onDark className="mb-8" />

          <p className="text-sm text-white/55">Для репетиторов и их учеников</p>

          {/* Маркер кладём поверх всей строки: на тёмной панели подчёркивание
              снизу оставляло верх букв нечитаемым. Перенос по словам, чтобы
              на узком экране строка не вылезала за край. */}
          <h1 className="mt-2 font-display text-[1.75rem] font-extrabold leading-[1.14] text-white sm:text-[2.3rem] md:text-[3rem] md:leading-[1.08]">
            Занятия, в которых{" "}
            <span className="marker-fill">виден результат</span>
          </h1>

          <p className="mt-5 max-w-md text-white/65">
            Расписание, домашние задания, баллы за пробники и материалы — в одном месте.
            Преподаватель ведёт занятия, а не переписку в десяти чатах.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Link
              href="/register?role=TEACHER"
              className="rounded-xl bg-[var(--marker-yellow)] px-6 py-3.5 text-center font-semibold text-[var(--ink-900)]"
            >
              Я преподаватель
            </Link>
            <Link
              href="/register?role=STUDENT"
              className="rounded-xl bg-white/10 px-6 py-3.5 text-center font-semibold text-white transition-colors hover:bg-white/15"
            >
              Я ученик или родитель
            </Link>
          </div>

          <p className="mt-6 text-sm text-white/45">
            Уже есть аккаунт?{" "}
            <Link href="/login" className="font-semibold text-white/80 underline-offset-4 hover:underline">
              Войти
            </Link>
          </p>
        </div>

        {/* Правая половина — кусок настоящего кабинета, а не абстрактная картинка */}
        <div className="paper-grid rounded-[26px] bg-surface-muted p-4 sm:p-5 md:p-7">
          <div className="sheet p-5">
            <p className="text-sm text-text-muted">Сегодня в 17:00</p>
            <p className="mt-1 font-display text-xl font-extrabold">
              Математика<span className="text-text-muted"> · Кира</span>
            </p>
            <div className="mt-4 flex gap-2">
              <span className="rounded-lg bg-[var(--pen-green)]/15 px-2.5 py-1 text-xs font-semibold text-mint">
                Запланировано
              </span>
              <span className="rounded-lg bg-surface-muted px-2.5 py-1 text-xs text-text-muted">
                90 минут
              </span>
            </div>
          </div>

          <div className="sheet mt-4 p-5">
            <p className="font-display font-bold">Цель: ОГЭ на 85</p>
            <div className="mt-3 flex items-baseline justify-between text-sm">
              <span className="text-text-muted">3 из 5 шагов</span>
              <span className="font-display font-bold text-mint">62%</span>
            </div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface-sunken">
              <div className="h-full w-[62%] rounded-full bg-[var(--pen-green)]" />
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-4">
            <div className="tile bg-[var(--marker-yellow)]/25 p-5">
              <p className="font-display text-[1.9rem] font-extrabold leading-none text-warning">2</p>
              <p className="mt-1.5 text-sm text-text-muted">домашки ждут</p>
            </div>
            <div className="tile bg-[var(--pen-blue)]/10 p-5">
              <p className="font-display text-[1.9rem] font-extrabold leading-none text-primary">78</p>
              <p className="mt-1.5 text-sm text-text-muted">балл за пробник</p>
            </div>
          </div>
        </div>
      </section>

      {teachers.length > 0 && (
        <section id="teachers" className="mx-auto max-w-6xl px-5 pb-16 sm:px-6 md:pb-20">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl font-extrabold md:text-[1.9rem]">Преподаватели</h2>
              <p className="mt-2 text-[0.95rem] text-text-muted">
                Познакомьтесь до первого занятия: кто ведёт, по каким предметам и как строит подготовку.
              </p>
            </div>
            <Link
              href="/register?role=STUDENT"
              className="rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-primary-dark"
            >
              Записаться на занятия
            </Link>
          </div>
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
            {teachers.map((t) => (
              <ShowcaseCardView key={t.id} card={t} />
            ))}
          </div>
        </section>
      )}

      <section className="mx-auto max-w-6xl px-5 pb-16 sm:px-6 md:pb-20">
        <h2 className="font-display text-2xl font-extrabold md:text-[1.9rem]">
          Что внутри кабинета
        </h2>

        <div className="mt-8 grid gap-x-10 gap-y-8 sm:grid-cols-2">
          {capabilities.map((c) => {
            const Icon = c.icon;
            return (
              <div key={c.title} className="border-t border-border-subtle pt-5">
                <Icon size={22} className="text-primary" strokeWidth={2} />
                <h3 className="mt-3 font-display text-lg font-bold">{c.title}</h3>
                <p className="mt-1.5 max-w-sm text-[0.95rem] leading-relaxed text-text-muted">
                  {c.text}
                </p>
              </div>
            );
          })}
        </div>
      </section>
      <footer className="border-t border-border-subtle">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-6 text-sm text-text-muted sm:px-6">
          <span>© {new Date().getFullYear()} TurtleLearn</span>
          <Link href="/privacy" className="hover:text-foreground">
            Политика конфиденциальности
          </Link>
          <Link href="/login" className="hover:text-foreground">
            Войти
          </Link>
        </div>
      </footer>
    </main>
  );
}
