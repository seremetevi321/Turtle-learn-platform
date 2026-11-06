"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Moon, Sun } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { ChangePasswordCard } from "@/components/change-password";
import { profileApi, type FullStudentProfile } from "@/lib/endpoints";
import { useAuthStore } from "@/lib/store";
import { AvatarUpload } from "@/components/avatar-upload";
import { useTheme } from "@/lib/use-theme";

export default function StudentProfilePage() {
  const { isDark, toggle } = useTheme();
  const { data: profile, isLoading } = useQuery({
    queryKey: ["student-profile"],
    queryFn: profileApi.getStudent,
  });

  return (
    <div>
      <PageHeader title="Профиль" subtitle="Ваши данные, пароль и оформление." />

      <div className="px-6 md:px-10 pb-10 grid md:grid-cols-2 gap-6">
        {isLoading && <p className="text-sm text-text-muted">Загружаем…</p>}
        {/* Начальные значения берём прямо из props при монтировании —
            эффект для синхронизации формы с запросом не нужен */}
        {profile && <ProfileForm key={profile.id} profile={profile} />}

        <div className="sheet p-6">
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

        <ChangePasswordCard />
      </div>
    </div>
  );
}

function ProfileForm({ profile }: { profile: FullStudentProfile }) {
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const [fullName, setFullName] = useState(profile.fullName);
  const [grade, setGrade] = useState(profile.grade ?? "");
  const [saved, setSaved] = useState(false);

  const save = useMutation({
    mutationFn: () => profileApi.updateStudent({ fullName, grade }),
    onSuccess: () => {
      setSaved(true);
      queryClient.invalidateQueries({ queryKey: ["student-profile"] });
      setTimeout(() => setSaved(false), 2000);
    },
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
      className="sheet p-6 space-y-4"
    >
      <AvatarUpload
        url={profile.avatarUrl}
        seed={user?.id ?? profile.id}
        onSave={async (avatarUrl) => {
          await profileApi.updateStudent({ avatarUrl });
          await queryClient.invalidateQueries({ queryKey: ["student-profile"] });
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
        <span className="text-sm font-medium text-foreground/80">Класс</span>
        <input
          value={grade}
          onChange={(e) => setGrade(e.target.value)}
          placeholder="Например: 8 класс"
          className="mt-1.5 w-full rounded-xl border border-border-subtle bg-surface px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
      </label>

      <div className="flex items-center gap-3 pt-1">
        <button
          type="submit"
          disabled={save.isPending}
          className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60 transition-colors"
        >
          {save.isPending ? "Сохраняем…" : "Сохранить"}
        </button>
        {saved && <span className="text-sm text-mint font-medium">Сохранено ✓</span>}
      </div>

      <p className="text-sm text-text-muted">Email аккаунта: {user?.email}</p>
    </form>
  );
}
