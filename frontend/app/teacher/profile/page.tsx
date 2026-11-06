"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { X, Moon, Sun } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { ChangePasswordCard } from "@/components/change-password";
import { profileApi, type FullTeacherProfile } from "@/lib/endpoints";
import { useAuthStore } from "@/lib/store";
import { AvatarUpload } from "@/components/avatar-upload";
import { useTheme } from "@/lib/use-theme";

export default function TeacherProfilePage() {
  const user = useAuthStore((s) => s.user);
  const { isDark, toggle } = useTheme();
  const { data: profile, isLoading } = useQuery({
    queryKey: ["teacher-profile"],
    queryFn: profileApi.getTeacher,
  });

  return (
    <div>
      <PageHeader
        title="Профиль"
        subtitle="Эти данные увидят ваши ученики — заполните их, чтобы платформа выглядела как ваша личная страница, а не просто список функций."
      />

      <div className="px-6 md:px-10 pb-10 max-w-2xl">
        {isLoading && <p className="text-sm text-text-muted">Загружаем…</p>}

        {/* Форма монтируется вместе с данными, поэтому начальные значения
            задаются прямо в useState — синхронизировать их эффектом не нужно */}
        {profile && <ProfileForm key={profile.id} profile={profile} />}

        <p className="mt-4 text-sm text-text-muted">Email аккаунта: {user?.email}</p>

        <div className="mt-6 max-w-md">
          <ChangePasswordCard />
        </div>

        <div className="mt-6 max-w-md sheet p-6">
          <h3 className="font-semibold text-sm">Оформление</h3>
          <p className="mt-1 text-sm text-text-muted">Тема интерфейса — по умолчанию светлая.</p>
          <div className="mt-3 grid grid-cols-2 gap-2 rounded-2xl bg-surface-muted p-1">
            <button
              onClick={() => isDark && toggle()}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold transition-colors ${
                !isDark ? "bg-surface shadow-sm text-primary" : "text-text-muted"
              }`}
            >
              <Sun size={15} /> Светлая
            </button>
            <button
              onClick={() => !isDark && toggle()}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold transition-colors ${
                isDark ? "bg-surface shadow-sm text-primary" : "text-text-muted"
              }`}
            >
              <Moon size={15} /> Тёмная
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Пояса России и соседних стран — для подавляющего большинства репетиторов хватит */
const TIMEZONES = [
  { id: "Europe/Kaliningrad", label: "Калининград (UTC+2)" },
  { id: "Europe/Moscow", label: "Москва (UTC+3)" },
  { id: "Europe/Samara", label: "Самара (UTC+4)" },
  { id: "Asia/Yekaterinburg", label: "Екатеринбург (UTC+5)" },
  { id: "Asia/Omsk", label: "Омск (UTC+6)" },
  { id: "Asia/Novosibirsk", label: "Новосибирск (UTC+7)" },
  { id: "Asia/Krasnoyarsk", label: "Красноярск (UTC+7)" },
  { id: "Asia/Irkutsk", label: "Иркутск (UTC+8)" },
  { id: "Asia/Yakutsk", label: "Якутск (UTC+9)" },
  { id: "Asia/Vladivostok", label: "Владивосток (UTC+10)" },
  { id: "Asia/Magadan", label: "Магадан (UTC+11)" },
  { id: "Asia/Kamchatka", label: "Камчатка (UTC+12)" },
  { id: "Europe/Minsk", label: "Минск (UTC+3)" },
  { id: "Asia/Almaty", label: "Алматы (UTC+5)" },
  { id: "Asia/Tashkent", label: "Ташкент (UTC+5)" },
  { id: "Europe/Berlin", label: "Берлин (UTC+1/+2)" },
];

function ProfileForm({ profile }: { profile: FullTeacherProfile }) {
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();

  const [fullName, setFullName] = useState(profile.fullName);
  const [bio, setBio] = useState(profile.bio ?? "");
  const [subjects, setSubjects] = useState<string[]>(profile.subjects);
  const [timezone, setTimezone] = useState(profile.timezone ?? "Europe/Moscow");
  const [subjectDraft, setSubjectDraft] = useState("");
  const [saved, setSaved] = useState(false);

  const save = useMutation({
    mutationFn: () => profileApi.updateTeacher({ fullName, bio, subjects, timezone }),
    onSuccess: () => {
      setSaved(true);
      queryClient.invalidateQueries({ queryKey: ["teacher-profile"] });
      setTimeout(() => setSaved(false), 2000);
    },
  });

  function addSubject() {
    const value = subjectDraft.trim();
    if (value && !subjects.includes(value)) {
      setSubjects([...subjects, value]);
    }
    setSubjectDraft("");
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
      className="sheet p-6 space-y-5"
    >
      <AvatarUpload
        url={profile.avatarUrl}
        seed={user?.id ?? profile.id}
        onSave={async (avatarUrl) => {
          await profileApi.updateTeacher({ avatarUrl });
          await queryClient.invalidateQueries({ queryKey: ["teacher-profile"] });
          await queryClient.invalidateQueries({ queryKey: ["me"] });
        }}
      />

      <label className="block">
        <span className="text-sm font-medium text-foreground/80">Имя и фамилия</span>
        <input
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          className="mt-1.5 w-full rounded-xl border border-border-subtle bg-surface px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
      </label>

      <label className="block">
        <span className="text-sm font-medium text-foreground/80">О себе</span>
        <textarea
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          rows={4}
          placeholder="Расскажите ученикам о своём опыте, подходе к занятиям, образовании…"
          className="mt-1.5 w-full rounded-xl border border-border-subtle bg-surface px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
      </label>

      <div>
        <span className="text-sm font-medium text-foreground/80">Предметы</span>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {subjects.map((s) => (
            <span
              key={s}
              className="flex items-center gap-1.5 rounded-full bg-primary/10 text-primary px-3 py-1.5 text-sm font-medium"
            >
              {s}
              <button
                type="button"
                onClick={() => setSubjects(subjects.filter((x) => x !== s))}
                aria-label={`Убрать ${s}`}
                className="hover:text-primary-dark"
              >
                <X size={13} />
              </button>
            </span>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <input
            value={subjectDraft}
            onChange={(e) => setSubjectDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addSubject();
              }
            }}
            placeholder="Например: Математика"
            className="flex-1 rounded-xl border border-border-subtle bg-surface px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
          <button
            type="button"
            onClick={addSubject}
            className="rounded-xl bg-surface-muted px-4 py-2 text-sm font-medium hover:bg-border-subtle transition-colors"
          >
            Добавить
          </button>
        </div>
      </div>

      <label className="block">
        <span className="text-sm font-medium text-foreground/80">Часовой пояс</span>
        <select
          value={timezone}
          onChange={(e) => setTimezone(e.target.value)}
          className="mt-1.5 w-full rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
        >
          {/* Свой пояс показываем, даже если его нет в списке */}
          {!TIMEZONES.some((tz) => tz.id === timezone) && <option value={timezone}>{timezone}</option>}
          {TIMEZONES.map((tz) => (
            <option key={tz.id} value={tz.id}>
              {tz.label}
            </option>
          ))}
        </select>
        <span className="mt-1 block text-xs text-text-muted">
          По нему постоянное расписание превращается в уроки, а финансы делятся по месяцам.
        </span>
      </label>

      <div className="flex items-center gap-3 pt-2">
        <button
          type="submit"
          disabled={save.isPending}
          className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60 transition-colors"
        >
          {save.isPending ? "Сохраняем…" : "Сохранить"}
        </button>
        {saved && <span className="text-sm text-mint font-medium">Сохранено ✓</span>}
      </div>
    </form>
  );
}
