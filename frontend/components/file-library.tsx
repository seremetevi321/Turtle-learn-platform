"use client";
import { Failure, Retry } from "@/components/feedback";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, FolderOpen, Plus } from "lucide-react";
import { FileAttachField } from "@/components/file-attach-field";
import { TurtleEmpty } from "@/components/turtle";
import { filesApi } from "@/lib/endpoints";
import { resolveFileUrl } from "@/lib/uploads";
import type { FileLibraryItem } from "@/lib/types";

/**
 * Библиотека материалов пары с папками.
 *
 * Плоский список перестаёт работать уже на втором десятке файлов: конспекты,
 * пробники и домашние лежат вперемешку. Папка — просто подпись на файле,
 * без отдельной сущности: так её можно завести на лету и не чинить дерево,
 * когда папка опустела.
 */
export function FileLibrary({
  linkId,
  /** Ученику показываем «вы», преподавателю — «учитель» в подписи автора */
  viewerRole,
}: {
  linkId: string;
  viewerRole: "TEACHER" | "STUDENT";
}) {
  const queryClient = useQueryClient();
  const {
    data: files,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["files", linkId],
    queryFn: () => filesApi.listForLink(linkId),
    enabled: !!linkId,
  });

  const [title, setTitle] = useState("");
  const [folder, setFolder] = useState("");
  const [attachment, setAttachment] = useState<{ url: string; name: string } | null>(null);
  const [openFolder, setOpenFolder] = useState<string | null>(null);

  const addFile = useMutation({
    mutationFn: () =>
      filesApi.add({
        linkId,
        title: title.trim() || attachment?.name || "Файл",
        fileUrl: attachment?.url ?? "",
        folder: folder.trim() || undefined,
      }),
    onSuccess: () => {
      setTitle("");
      setAttachment(null);
      setOpenFolder(folder.trim() || null);
      void queryClient.invalidateQueries({ queryKey: ["search-files"] });
      queryClient.invalidateQueries({ queryKey: ["files", linkId] });
    },
  });

  // Уже существующие папки — чтобы положить файл в ту же, а не завести дубль
  const existingFolders = [
    ...new Set((files ?? []).map((f) => f.folder).filter((f): f is string => !!f)),
  ].sort((a, b) => a.localeCompare(b, "ru"));

  const grouped = new Map<string, FileLibraryItem[]>();
  for (const file of files ?? []) {
    const key = file.folder ?? "";
    grouped.set(key, [...(grouped.get(key) ?? []), file]);
  }
  // Корень показываем последним: именованные папки важнее россыпи файлов
  const groups = [...grouped.entries()].sort(([a], [b]) => {
    if (!a) return 1;
    if (!b) return -1;
    return a.localeCompare(b, "ru");
  });

  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (attachment) addFile.mutate();
        }}
        className="sheet flex flex-wrap items-center gap-2 p-4"
      >
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Название (необязательно)"
          className="min-w-[160px] flex-1 rounded-xl border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
        <input
          value={folder}
          onChange={(e) => setFolder(e.target.value)}
          list="library-folders"
          placeholder="Папка"
          className="w-40 rounded-xl border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
        <datalist id="library-folders">
          {existingFolders.map((f) => (
            <option key={f} value={f} />
          ))}
        </datalist>
        <FileAttachField attachment={attachment} onChange={setAttachment} label="Выбрать файл" />
        <button
          type="submit"
          disabled={addFile.isPending || !attachment}
          className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary-dark disabled:opacity-60"
        >
          <Plus size={15} />
          Добавить
        </button>
        <Failure error={addFile.error} />
      </form>
      {isError && <Retry retry={refetch} />}

      {existingFolders.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            onClick={() => setOpenFolder(null)}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
              openFolder === null
                ? "bg-primary/10 text-primary"
                : "bg-surface-muted text-text-muted hover:text-primary"
            }`}
          >
            Все
          </button>
          {existingFolders.map((f) => (
            <button
              key={f}
              onClick={() => setOpenFolder(f)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                openFolder === f
                  ? "bg-primary/10 text-primary"
                  : "bg-surface-muted text-text-muted hover:text-primary"
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      )}

      {isLoading && <p className="mt-4 text-sm text-text-muted">Загружаем…</p>}

      {groups
        .filter(([name]) => openFolder === null || name === openFolder)
        .map(([name, items]) => (
          <section key={name || "root"} className="mt-6">
            <h3 className="flex items-center gap-2 font-display text-[1.05rem] font-bold">
              {name ? (
                <>
                  <FolderOpen size={17} className="text-primary" />
                  {name}
                </>
              ) : (
                "Без папки"
              )}
              <span className="text-sm font-medium text-text-muted">{items.length}</span>
            </h3>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {items.map((f) => (
                <a
                  key={f.id}
                  id={"work-" + f.id}
                  href={resolveFileUrl(f.fileUrl)}
                  target="_blank"
                  rel="noreferrer"
                  className="sheet lift flex items-center gap-3 p-4"
                >
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                    <FileText size={18} />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-medium">{f.title}</p>
                    <p className="mt-0.5 text-xs text-text-muted">
                      Добавил:{" "}
                      {f.uploadedBy === viewerRole ? "вы" : f.uploadedBy === "TEACHER" ? "учитель" : "ученик"}{" "}
                      · {new Date(f.createdAt).toLocaleDateString("ru-RU")}
                    </p>
                  </div>
                </a>
              ))}
            </div>
          </section>
        ))}

      {/* Маскот живёт только в кабинете ученика — у преподавателя тихо */}
      {!isLoading &&
        files?.length === 0 &&
        (viewerRole === "STUDENT" ? (
          <TurtleEmpty
            pose="read"
            title="Полка пока пустая"
            hint="Конспекты и разборы, которые вы добавите, останутся здесь."
          />
        ) : (
          <p className="mt-6 text-sm text-text-muted">
            Файлов пока нет. Добавленные материалы увидит и ученик.
          </p>
        ))}
    </>
  );
}
