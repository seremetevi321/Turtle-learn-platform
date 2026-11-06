"use client";

import { useRef, useState } from "react";
import { Paperclip, X, Loader2 } from "lucide-react";
import { uploadFile } from "@/lib/uploads";

export function FileAttachField({
  attachment,
  onChange,
  label = "Прикрепить файл",
}: {
  attachment: { url: string; name: string } | null;
  onChange: (attachment: { url: string; name: string } | null) => void;
  label?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(file: File) {
    setError(null);
    setUploading(true);
    try {
      const { url, originalName } = await uploadFile(file);
      onChange({ url, name: originalName });
    } catch {
      setError("Не получилось загрузить файл — проверьте формат и размер (до 20 МБ)");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  if (attachment) {
    return (
      <div className="flex items-center gap-2 rounded-xl bg-surface-muted px-3 py-2 text-sm">
        <Paperclip size={14} className="shrink-0 text-text-muted" />
        <span className="truncate flex-1">{attachment.name}</span>
        <button
          type="button"
          onClick={() => onChange(null)}
          aria-label="Убрать файл"
          className="shrink-0 text-text-muted hover:text-danger"
        >
          <X size={15} />
        </button>
      </div>
    );
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={uploading}
        className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-border-subtle px-3 py-2 text-sm font-medium text-text-muted hover:border-primary hover:text-primary transition-colors disabled:opacity-60"
      >
        {uploading ? <Loader2 size={14} className="animate-spin" /> : <Paperclip size={14} />}
        {uploading ? "Загружаем…" : label}
      </button>
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file);
        }}
      />
      {error && <p className="mt-1 text-xs text-danger">{error}</p>}
    </div>
  );
}
