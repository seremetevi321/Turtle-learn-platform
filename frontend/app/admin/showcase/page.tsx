"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Eye, EyeOff, ImagePlus, Pencil, Plus, Trash2, X } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { ShowcaseCardView } from "@/components/showcase-card";
import { inputClass } from "@/components/admin-ui";
import { showcaseApi, type ShowcaseCard, type ShowcaseInput } from "@/lib/admin";
import { apiError } from "@/lib/bank";
import { uploadFile } from "@/lib/uploads";
import { shrinkImage } from "@/lib/shrink-image";

const EMPTY: ShowcaseInput = {
  fullName: "",
  photoUrl: null,
  subjects: [],
  headline: "",
  description: "",
  isPublished: true,
};

export default function AdminShowcasePage() {
  const queryClient = useQueryClient();
  const { data: cards, isLoading } = useQuery({ queryKey: ["admin-showcase"], queryFn: showcaseApi.list });
  // null — форма закрыта; "new" — новая карточка; иначе id редактируемой
  const [editing, setEditing] = useState<string | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin-showcase"] });

  const reorder = useMutation({ mutationFn: showcaseApi.reorder, onSuccess: refresh });
  const toggle = useMutation({
    mutationFn: (card: ShowcaseCard) => showcaseApi.setPublished(card, !card.isPublished),
    onSuccess: refresh,
  });
  const remove = useMutation({ mutationFn: showcaseApi.remove, onSuccess: refresh });

  const move = (index: number, delta: number) => {
    if (!cards) return;
    const ids = cards.map((c) => c.id);
    const [id] = ids.splice(index, 1);
    ids.splice(index + delta, 0, id);
    reorder.mutate(ids);
  };

  const editingCard = cards?.find((c) => c.id === editing);

  return (
    <div>
      <PageHeader
        title="Витрина"
        subtitle="Карточки преподавателей на главной странице сайта. Их видят все посетители до регистрации."
        action={
          editing === null && (
            <button
              onClick={() => setEditing("new")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark"
            >
              <Plus size={16} /> Добавить преподавателя
            </button>
          )
        }
      />
      <div className="space-y-8 px-6 pb-10 md:px-10">
        {editing !== null && (
          <CardEditor
            key={editing}
            initial={
              editingCard
                ? {
                    fullName: editingCard.fullName,
                    photoUrl: editingCard.photoUrl,
                    subjects: editingCard.subjects,
                    headline: editingCard.headline ?? "",
                    description: editingCard.description,
                    isPublished: editingCard.isPublished,
                  }
                : EMPTY
            }
            cardId={editingCard?.id}
            onClose={() => setEditing(null)}
            onSaved={() => {
              setEditing(null);
              void refresh();
            }}
          />
        )}

        {isLoading && <p className="text-sm text-text-muted">Загружаем…</p>}
        {cards?.length === 0 && editing === null && (
          <div className="sheet p-6 text-sm text-text-muted">
            Витрина пуста — на главной этот раздел не показывается. Добавьте первого преподавателя: фото, предметы и
            пару абзацев о нём.
          </div>
        )}
        {(reorder.isError || toggle.isError || remove.isError) && (
          <p className="text-sm text-danger">{apiError(reorder.error ?? toggle.error ?? remove.error, "Не получилось")}</p>
        )}

        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3 [&>*]:min-w-0">
          {cards?.map((card, index) => (
            <div key={card.id} className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-1">
                <span className="mr-auto text-xs font-semibold text-text-muted">
                  {card.isPublished ? `№${index + 1} на главной` : "Скрыта"}
                </span>
                <IconButton label="Выше" disabled={index === 0 || reorder.isPending} onClick={() => move(index, -1)}>
                  <ArrowUp size={15} />
                </IconButton>
                <IconButton
                  label="Ниже"
                  disabled={index === cards.length - 1 || reorder.isPending}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown size={15} />
                </IconButton>
                <IconButton
                  label={card.isPublished ? "Скрыть с главной" : "Показать на главной"}
                  onClick={() => toggle.mutate(card)}
                >
                  {card.isPublished ? <EyeOff size={15} /> : <Eye size={15} />}
                </IconButton>
                <IconButton label="Изменить" onClick={() => setEditing(card.id)}>
                  <Pencil size={15} />
                </IconButton>
                <IconButton
                  label="Удалить"
                  danger
                  onClick={() => {
                    if (window.confirm(`Удалить карточку «${card.fullName}» с витрины?`)) remove.mutate(card.id);
                  }}
                >
                  <Trash2 size={15} />
                </IconButton>
              </div>
              <ShowcaseCardView card={card} muted={!card.isPublished} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function IconButton({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`grid h-8 w-8 place-items-center rounded-lg text-text-muted transition-colors disabled:opacity-30 ${
        danger ? "hover:bg-danger/10 hover:text-danger" : "hover:bg-surface-muted hover:text-primary"
      }`}
    >
      {children}
    </button>
  );
}

function CardEditor({
  initial,
  cardId,
  onClose,
  onSaved,
}: {
  initial: ShowcaseInput;
  cardId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<ShowcaseInput>(initial);
  const [subjectsText, setSubjectsText] = useState(initial.subjects.join(", "));
  const fileInput = useRef<HTMLInputElement>(null);
  const set = <K extends keyof ShowcaseInput>(key: K, value: ShowcaseInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const upload = useMutation({
    mutationFn: async (file: File) => uploadFile(await shrinkImage(file)),
    onSuccess: (res) => set("photoUrl", res.url),
  });
  const save = useMutation({
    mutationFn: () => {
      const data = {
        ...form,
        subjects: subjectsText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      };
      return cardId ? showcaseApi.update(cardId, data) : showcaseApi.create(data);
    },
    onSuccess: onSaved,
  });

  const preview = {
    id: "preview",
    fullName: form.fullName || "Имя преподавателя",
    photoUrl: form.photoUrl,
    headline: form.headline || null,
    subjects: subjectsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    description: form.description || "Здесь будет рассказ о преподавателе.",
  };

  return (
    <section className="grid gap-6 lg:grid-cols-[1.2fr_1fr] [&>*]:min-w-0">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
        className="sheet space-y-4 p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-lg font-bold">{cardId ? "Изменить карточку" : "Новая карточка"}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="grid h-8 w-8 place-items-center rounded-lg text-text-muted hover:bg-surface-muted"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={fileInput}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) upload.mutate(file);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            disabled={upload.isPending}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle px-4 py-2 text-sm font-semibold hover:border-primary/40 hover:text-primary disabled:opacity-60"
          >
            <ImagePlus size={16} /> {upload.isPending ? "Загружаем фото…" : form.photoUrl ? "Заменить фото" : "Загрузить фото"}
          </button>
          {form.photoUrl && (
            <button type="button" onClick={() => set("photoUrl", null)} className="text-sm text-text-muted hover:text-danger">
              Убрать фото
            </button>
          )}
          {upload.isError && <span className="text-sm text-danger">{apiError(upload.error, "Фото не загрузилось")}</span>}
        </div>

        <label className="block">
          <span className="text-sm font-medium text-foreground/80">Имя и фамилия</span>
          <input
            value={form.fullName}
            onChange={(e) => set("fullName", e.target.value)}
            maxLength={80}
            required
            className={`${inputClass} mt-1.5 w-full`}
          />
        </label>
        <label className="block">
          <span className="text-sm font-medium text-foreground/80">Строка под именем</span>
          <input
            value={form.headline}
            onChange={(e) => set("headline", e.target.value)}
            maxLength={120}
            placeholder="Например: ЕГЭ и ОГЭ, 5 лет опыта"
            className={`${inputClass} mt-1.5 w-full`}
          />
        </label>
        <label className="block">
          <span className="text-sm font-medium text-foreground/80">Предметы через запятую</span>
          <input
            value={subjectsText}
            onChange={(e) => setSubjectsText(e.target.value)}
            placeholder="Математика, Физика"
            className={`${inputClass} mt-1.5 w-full`}
          />
        </label>
        <label className="block">
          <span className="flex items-baseline justify-between text-sm font-medium text-foreground/80">
            О преподавателе
            <span className="text-xs font-normal text-text-muted tabular-nums">{form.description.length} / 1200</span>
          </span>
          <textarea
            value={form.description}
            onChange={(e) => set("description", e.target.value)}
            maxLength={1200}
            rows={7}
            required
            placeholder="Образование, опыт, результаты учеников, как проходят занятия"
            className={`${inputClass} mt-1.5 w-full resize-y`}
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.isPublished}
            onChange={(e) => set("isPublished", e.target.checked)}
            className="h-4 w-4 accent-[var(--pen-blue)]"
          />
          Показывать на главной
        </label>

        {save.isError && <p className="text-sm text-danger">{apiError(save.error, "Не получилось сохранить")}</p>}
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={save.isPending || upload.isPending}
            className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60"
          >
            {save.isPending ? "Сохраняем…" : cardId ? "Сохранить" : "Добавить на витрину"}
          </button>
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm text-text-muted hover:text-foreground">
            Отмена
          </button>
        </div>
      </form>

      <div>
        <p className="mb-2 text-xs font-semibold text-text-muted">Так карточка выглядит на главной</p>
        <div className="max-w-sm">
          <ShowcaseCardView card={preview} />
        </div>
      </div>
    </section>
  );
}
