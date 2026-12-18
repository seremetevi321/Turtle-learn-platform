"use client";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlignJustify, Check, ChevronDown, Grid2x2, Grid3x3, Palette, Square, X } from "lucide-react";
import { boardEmit, type BoardPaper, type PaperStyle } from "@/lib/board";
import { defaultColors, paperPalette } from "@/lib/board-paper";

const formats = {
  grid: { label: "Клетка", icon: Grid3x3 },
  large: { label: "Крупная клетка", icon: Grid2x2 },
  ruled: { label: "Линейка", icon: AlignJustify },
  plain: { label: "Чистый лист", icon: Square },
};

const backgrounds = [
  ["#ffffff", "Белый"],
  ["#fff4d6", "Кремовый"],
  ["#e5f6e8", "Мятный"],
  ["#e3f2ff", "Голубой"],
  ["#121212", "Чёрный"],
  ["#164637", "Школьная доска"],
] as const;

function ColorInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label
      className="relative grid size-9 place-items-center rounded-full border border-foreground/20 focus-within:ring-2 focus-within:ring-primary"
      style={{ backgroundColor: value }}
      title={label}
    >
      <Palette size={20} className="text-white mix-blend-difference" />
      <input
        type="color"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
      />
    </label>
  );
}

export function PaperPicker({
  boardId,
  paper,
  dark,
  online,
  onPaper,
}: {
  boardId: string;
  paper: BoardPaper;
  dark: boolean;
  online: boolean;
  onPaper: (paper: BoardPaper) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<PaperStyle>(paper);
  const [revision, setRevision] = useState(paper.paperRevision);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const stale = paper.paperRevision !== revision;
  const palette = paperPalette(draft, dark);
  const Icon = formats[paper.paper].icon;

  function refresh() {
    setDraft(paper);
    setRevision(paper.paperRevision);
    setError("");
  }
  async function save() {
    if (saving || !online || stale) return;
    setSaving(true);
    setError("");
    try {
      const { backgroundColor, gridColor, gridOpacity } = draft;
      const reply = await boardEmit<BoardPaper & { conflict?: boolean }>("board:paper", {
        boardId,
        paper: draft.paper,
        backgroundColor,
        gridColor,
        gridOpacity,
        expectedRevision: revision,
      });
      onPaper(reply);
      if (!reply.conflict) dialog.current?.close();
    } catch {
      setError("Не удалось сохранить оформление. Проверьте соединение и повторите.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        aria-label="Оформление листа"
        aria-haspopup="dialog"
        className="inline-flex gap-1.5 items-center bg-surface-muted rounded-xl h-10 px-2.5 hover:text-primary disabled:opacity-60"
        title={online ? "Оформление листа · фон и разметка" : "Оформление доступно после подключения"}
        disabled={!online || saving}
        onClick={() => {
          refresh();
          dialog.current?.showModal();
        }}
      >
        <Icon size={17} className="text-primary" />
        <span className="hidden sm:inline">{formats[paper.paper].label}</span>
        <ChevronDown size={14} />
      </button>
      {createPortal(
        <dialog
          ref={dialog}
          aria-labelledby="paper-title"
          onKeyDown={(e) => e.stopPropagation()}
          className="m-auto w-[min(94vw,420px)] max-h-[92dvh] rounded-3xl bg-surface text-foreground text-sm shadow-2xl backdrop:bg-black/40 overflow-y-auto overscroll-contain"
          onCancel={(event) => {
            if (saving) event.preventDefault();
          }}
        >
          <div className="p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 id="paper-title" className="text-lg font-bold">
                Оформление листа
              </h2>
              <button
                type="button"
                aria-label="Закрыть"
                className="grid size-9 place-items-center rounded-full bg-surface-muted"
                disabled={saving}
                onClick={() => dialog.current?.close()}
              >
                <X size={18} />
              </button>
            </div>
            <div
              className="paper-preview grid h-20 sm:h-24 place-items-center rounded-2xl border border-foreground/10 font-serif italic text-2xl"
              aria-hidden="true"
              data-paper={draft.paper}
              style={palette.style}
            >
              x² + y² = 25
            </div>
            <fieldset disabled={saving} className="space-y-4">
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Разметка листа">
                {(Object.keys(formats) as Array<PaperStyle["paper"]>).map((type) => {
                  const { label, icon: Symbol } = formats[type];
                  return (
                    <button
                      type="button"
                      key={type}
                      onClick={() => setDraft({ ...draft, paper: type })}
                      className="inline-flex gap-2 items-center rounded-xl px-2.5 py-3 bg-surface-muted text-xs sm:text-sm font-medium aria-pressed:bg-primary/10 aria-pressed:ring-1 aria-pressed:ring-inset aria-pressed:ring-primary aria-pressed:text-primary"
                      aria-pressed={draft.paper === type}
                    >
                      <Symbol size={16} /> {label}
                    </button>
                  );
                })}
              </div>
              <div>
                <div className="flex justify-between items-center mb-2">
                  <span className="font-semibold">Цвет фона</span>
                  <button
                    type="button"
                    className="text-xs text-primary aria-pressed:font-bold"
                    aria-pressed={draft.backgroundColor === null}
                    onClick={() => setDraft({ ...draft, backgroundColor: null })}
                  >
                    По теме сайта
                  </button>
                </div>
                <div className="flex justify-between items-center">
                  {backgrounds.map(([color, label]) => (
                    <button
                      type="button"
                      key={color}
                      title={label}
                      aria-label={label}
                      aria-pressed={draft.backgroundColor === color}
                      className="grid size-9 place-items-center rounded-full border border-foreground/20 aria-pressed:ring-2 aria-pressed:ring-primary aria-pressed:ring-offset-2 ring-offset-surface"
                      style={{ backgroundColor: color }}
                      onClick={() => setDraft({ ...draft, backgroundColor: color })}
                    >
                      {draft.backgroundColor === color && (
                        <Check size={17} strokeWidth={3} style={{ color: palette.style.color }} />
                      )}
                    </button>
                  ))}
                  <ColorInput
                    label="Свой цвет фона"
                    value={palette.background}
                    onChange={(backgroundColor) => setDraft({ ...draft, backgroundColor })}
                  />
                </div>
              </div>
              {draft.paper !== "plain" && (
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold mr-auto">Цвет линий</span>
                    <button
                      type="button"
                      className="text-xs text-primary aria-pressed:font-bold"
                      aria-pressed={draft.gridColor === null}
                      onClick={() => setDraft({ ...draft, gridColor: null })}
                    >
                      Авто
                    </button>
                    <ColorInput
                      label="Цвет линий"
                      value={palette.line}
                      onChange={(gridColor) => setDraft({ ...draft, gridColor })}
                    />
                  </div>
                  <label className="flex items-center gap-3 mt-2 text-xs">
                    Непрозрачность
                    <input
                      aria-label="Непрозрачность линий"
                      type="range"
                      min="0"
                      max="100"
                      step="1"
                      value={draft.gridOpacity}
                      className="min-w-0 flex-1 h-7 accent-primary"
                      onChange={(e) => setDraft({ ...draft, gridOpacity: e.target.valueAsNumber })}
                    />
                    <span className="w-9 text-right tabular-nums">{draft.gridOpacity}%</span>
                  </label>
                </div>
              )}
            </fieldset>
            {stale ? (
              <div role="alert" className="text-sm">
                Собеседник изменил оформление.{" "}
                <button type="button" onClick={refresh} className="text-primary font-semibold">
                  Загрузить новые настройки
                </button>
              </div>
            ) : (
              <p role="status" className="text-xs text-text-muted">
                {!online
                  ? "Нет соединения. Дождитесь подключения."
                  : error || "Оформление общее для вас и собеседника."}
              </p>
            )}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={saving}
                className="h-11 px-2 text-text-muted hover:text-foreground"
                onClick={() => setDraft({ ...draft, ...defaultColors })}
              >
                Сбросить цвета
              </button>
              <button
                type="button"
                disabled={saving || !online || stale}
                onClick={save}
                className="rounded-xl bg-primary px-5 h-11 font-semibold text-white disabled:opacity-50"
              >
                {saving ? "Сохраняем…" : "Применить"}
              </button>
            </div>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}
