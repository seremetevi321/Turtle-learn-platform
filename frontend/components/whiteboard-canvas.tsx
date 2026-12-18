"use client";

import "@excalidraw/excalidraw/index.css";
import "./lesson-paper.css";
import { Download } from "lucide-react";
import { exportPaper } from "@/lib/export-paper";
import { createPortal } from "react-dom";
import { FitBoard, LessonTools, usePaper, useShiftLine } from "./lesson-paper";
import type { BoardPaper } from "@/lib/board";
import { defaultColors, paperPalette } from "@/lib/board-paper";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  CaptureUpdateAction,
  Excalidraw,
  FONT_FAMILY,
  getCommonBounds,
  MainMenu,
  reconcileElements,
  restoreElements,
} from "@excalidraw/excalidraw";
import type {
  AppState,
  BinaryFileData,
  BinaryFiles,
  Collaborator,
  ExcalidrawImperativeAPI,
  SocketId,
} from "@excalidraw/excalidraw/types";
import type { OrderedExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { RemoteExcalidrawElement } from "@excalidraw/excalidraw/data/reconcile";
import { boardEmit, getBoardSocket, type BoardFileRef, type BoardJoin, type RemoteCursor } from "@/lib/board";
import { resolveFileUrl, uploadFile } from "@/lib/uploads";

/** Как часто отправлять правки и движения курсора */
const SEND_EVERY_MS = 80;
const CURSOR_EVERY_MS = 50;
/** Курсор собеседника гаснет, если он не двигался столько времени */
const CURSOR_IDLE_MS = 15_000;

export type BoardStatus = "connecting" | "online" | "offline";

type Element = OrderedExcalidrawElement;

/** Порядок элементов задаётся дробным индексом — сортируем по нему */
function byIndex(a: { index?: string | null }, b: { index?: string | null }) {
  const x = a.index ?? "";
  const y = b.index ?? "";
  return x < y ? -1 : x > y ? 1 : 0;
}

async function toDataURL(url: string): Promise<string> {
  const blob = await (await fetch(resolveFileUrl(url))).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export default function WhiteboardCanvas({
  boardId,
  tools,
  online,
  readOnly,
  dark,
  onStatus,
}: {
  boardId: string;
  tools: HTMLDivElement | null;
  online: boolean;
  readOnly: boolean;
  dark: boolean;
  onStatus?: (status: BoardStatus) => void;
}) {
  const [initial, setInitial] = useState<{ elements: Element[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const [paperState, setPaperState] = useState<BoardPaper>({
    paper: "plain",
    paperRevision: -1,
    ...defaultColors,
  });
  const applyPaper = useCallback(
    ({ paper, paperRevision, backgroundColor, gridColor, gridOpacity }: BoardPaper) => {
      setPaperState((prev) =>
        paperRevision > prev.paperRevision
          ? { paper, paperRevision, backgroundColor, gridColor, gridOpacity }
          : prev,
      );
    },
    [],
  );
  const { paper } = paperState;
  const palette = paperPalette(paperState, dark);
  usePaper(api, root, paper);
  useShiftLine(api, root, readOnly);
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  /** Версия каждого элемента, которую сервер уже знает (наша или чужая) */
  const synced = useRef(new Map<string, number>());
  /** Картинки, которые уже есть на сервере или сейчас грузятся */
  const knownFiles = useRef(new Set<string>());
  /** Картинки, пришедшие до того, как доска отрисовалась */
  const pendingFiles = useRef<BoardFileRef[]>([]);
  /** Правки собеседника, пришедшие до того, как доска отрисовалась */
  const pendingRemote = useRef<unknown[]>([]);
  const collaborators = useRef(new Map<SocketId, Collaborator & { seenAt: number }>());
  const sendTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCursorAt = useRef(0);
  const onStatusRef = useRef(onStatus);
  useEffect(() => {
    onStatusRef.current = onStatus;
  }, [onStatus]);

  const rememberSynced = useCallback((elements: readonly { id: string; version: number }[]) => {
    for (const el of elements) {
      const known = synced.current.get(el.id) ?? -1;
      if (el.version > known) synced.current.set(el.id, el.version);
    }
  }, []);

  /** Отправить всё, что изменилось с прошлой отправки */
  const flush = useCallback(() => {
    sendTimer.current = null;
    const excalidraw = apiRef.current;
    if (!excalidraw || readOnly) return;
    const changed = excalidraw
      .getSceneElementsIncludingDeleted()
      .filter((el) => el.version > (synced.current.get(el.id) ?? -1));
    if (!changed.length) return;
    // Помечаем сразу: если сервер не примет — пришлём снова после переподключения
    rememberSynced(changed);
    for (let i = 0; i < changed.length; i += 500) {
      void boardEmit("board:update", { boardId, elements: changed.slice(i, i + 500) }).catch(() => {
        for (const el of changed) synced.current.delete(el.id);
      });
    }
  }, [boardId, readOnly, rememberSynced]);

  const scheduleFlush = useCallback(() => {
    if (!sendTimer.current) sendTimer.current = setTimeout(flush, SEND_EVERY_MS);
  }, [flush]);

  const addRemoteFiles = useCallback(async (files: BoardFileRef[]) => {
    const excalidraw = apiRef.current;
    if (!excalidraw) {
      pendingFiles.current.push(...files);
      return;
    }
    const fresh = files.filter((f) => !excalidraw.getFiles()[f.id]);
    for (const f of fresh) knownFiles.current.add(f.id);
    const loaded = await Promise.all(
      fresh.map(async (f): Promise<BinaryFileData | null> => {
        try {
          return {
            id: f.id as BinaryFileData["id"],
            mimeType: f.mimeType as BinaryFileData["mimeType"],
            dataURL: (await toDataURL(f.url)) as BinaryFileData["dataURL"],
            created: Date.now(),
          };
        } catch {
          return null;
        }
      }),
    );
    const ok = loaded.filter((f): f is BinaryFileData => f !== null);
    if (ok.length) excalidraw.addFiles(ok);
  }, []);

  // На узком экране первая запись собеседника может оказаться за краем листа.
  // Один раз подгоняем вид, если пользователь ещё не начал двигать холст или писать.
  const moved = useRef(false);
  const firstView = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const node = root.current;
    if (!api || !node) return;
    moved.current = false;
    function cancel() {
      moved.current = true;
      if (firstView.current !== null) clearTimeout(firstView.current);
      firstView.current = null;
    }
    node.addEventListener("pointerdown", cancel, true);
    node.addEventListener("wheel", cancel, true);
    return () => {
      cancel();
      node.removeEventListener("pointerdown", cancel, true);
      node.removeEventListener("wheel", cancel, true);
    };
  }, [api]);

  /** Слить чужие элементы с нашими, не трогая нашу историю отмены */
  const applyRemote = useCallback(
    (remote: unknown[]) => {
      const excalidraw = apiRef.current;
      if (!remote.length) return;
      if (!excalidraw) {
        pendingRemote.current.push(...remote);
        return;
      }
      const restored = restoreElements(remote as Element[], null) as unknown as RemoteExcalidrawElement[];
      const local = excalidraw.getSceneElementsIncludingDeleted();
      const merged = reconcileElements(local, restored, excalidraw.getAppState());
      if (
        !local.length &&
        !moved.current &&
        !firstView.current &&
        excalidraw.getAppState().cursorButton !== "down"
      ) {
        firstView.current = setTimeout(() => {
          firstView.current = null;
          const elements = excalidraw.getSceneElements();
          if (!elements.length) return;
          const { scrollX, scrollY, width, height, zoom } = excalidraw.getAppState();
          const [x1, y1, x2, y2] = getCommonBounds(elements);
          if (
            (x1 + scrollX) * zoom.value < 0 ||
            (y1 + scrollY) * zoom.value < 0 ||
            (x2 + scrollX) * zoom.value > width ||
            (y2 + scrollY) * zoom.value > height
          ) {
            excalidraw.scrollToContent(elements, {
              fitToViewport: true,
              viewportZoomFactor: 0.78,
              maxZoom: zoom.value,
            });
          }
        }, 280);
      }
      rememberSynced(restored);
      excalidraw.updateScene({ elements: merged, captureUpdate: CaptureUpdateAction.NEVER });
    },
    [rememberSynced],
  );

  const renderCollaborators = useCallback(() => {
    apiRef.current?.updateScene({
      collaborators: new Map(collaborators.current),
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  }, []);

  // Вход в доску. Повторяется при каждом переподключении: сервер отдаёт
  // свежую сцену, мы сливаем её со своей и досылаем то, чего он не видел.
  useEffect(() => {
    const socket = getBoardSocket();
    let cancelled = false;
    let first = true;

    const join = async () => {
      onStatusRef.current?.("connecting");
      try {
        const scene = await boardEmit<BoardJoin>("board:join", { boardId });
        if (cancelled) return;
        applyPaper(scene);
        onStatusRef.current?.("online");
        const elements = restoreElements(scene.elements as Element[], null).sort(byIndex) as Element[];
        if (first) {
          first = false;
          rememberSynced(elements);
          setInitial({ elements });
        } else {
          applyRemote(scene.elements);
          scheduleFlush();
        }
        void addRemoteFiles(scene.files);
      } catch (e) {
        if (cancelled) return;
        onStatusRef.current?.("offline");
        if (first) setError(e instanceof Error ? e.message : "Не удалось открыть доску");
      }
    };

    const onPaper = (data: BoardPaper & { id: string }) => {
      if (data.id === boardId) applyPaper(data);
    };
    const onUpdate = ({ elements }: { elements: unknown[] }) => applyRemote(elements);
    const onFile = (file: BoardFileRef) => void addRemoteFiles([file]);
    const onCursor = (c: RemoteCursor) => {
      collaborators.current.set(c.userId as SocketId, {
        id: c.userId,
        username: c.name,
        color: { background: c.color, stroke: c.color },
        pointer: { x: c.x, y: c.y, tool: c.tool },
        seenAt: Date.now(),
      });
      renderCollaborators();
    };
    const onLeft = ({ userId }: { userId: string }) => {
      if (collaborators.current.delete(userId as SocketId)) renderCollaborators();
    };
    const onDisconnect = () => onStatusRef.current?.("offline");

    socket.on("connect", join);
    socket.on("disconnect", onDisconnect);
    socket.on("board:paper", onPaper);
    socket.on("board:update", onUpdate);
    socket.on("board:file", onFile);
    socket.on("board:cursor", onCursor);
    socket.on("board:left", onLeft);
    if (socket.connected) void join();

    // Гасим курсоры тех, кто давно не двигал мышью
    const idle = setInterval(() => {
      const now = Date.now();
      let changed = false;
      for (const [id, c] of collaborators.current) {
        if (now - c.seenAt > CURSOR_IDLE_MS) {
          collaborators.current.delete(id);
          changed = true;
        }
      }
      if (changed) renderCollaborators();
    }, 3000);

    return () => {
      cancelled = true;
      clearInterval(idle);
      socket.off("connect", join);
      socket.off("disconnect", onDisconnect);
      socket.off("board:paper", onPaper);
      socket.off("board:update", onUpdate);
      socket.off("board:file", onFile);
      socket.off("board:cursor", onCursor);
      socket.off("board:left", onLeft);
      if (sendTimer.current) {
        clearTimeout(sendTimer.current);
        flush();
      }
      void boardEmit("board:leave", { boardId }).catch(() => undefined);
    };
  }, [
    boardId,
    applyPaper,
    applyRemote,
    addRemoteFiles,
    rememberSynced,
    renderCollaborators,
    scheduleFlush,
    flush,
  ]);

  // Картинки, пришедшие раньше, чем доска отрисовалась
  useEffect(() => {
    apiRef.current = api;
    if (api && pendingRemote.current.length) {
      const remote = pendingRemote.current;
      pendingRemote.current = [];
      applyRemote(remote);
    }
    if (api && pendingFiles.current.length) {
      const files = pendingFiles.current;
      pendingFiles.current = [];
      void addRemoteFiles(files);
    }
  }, [api, addRemoteFiles, applyRemote]);

  /** Новая картинка на доске: загрузить файл и сообщить его адрес */
  const uploadNewFiles = useCallback(
    (files: BinaryFiles) => {
      for (const file of Object.values(files)) {
        if (knownFiles.current.has(file.id)) continue;
        knownFiles.current.add(file.id);
        void (async () => {
          try {
            const blob = await (await fetch(file.dataURL)).blob();
            const ext = file.mimeType.split("/")[1] ?? "png";
            const uploaded = await uploadFile(new File([blob], `board.${ext}`, { type: file.mimeType }));
            await boardEmit("board:file", {
              boardId,
              fileId: file.id,
              url: uploaded.url.split("?")[0],
              mimeType: file.mimeType,
            });
          } catch {
            // Не загрузилось — попробуем при следующем изменении доски
            knownFiles.current.delete(file.id);
          }
        })();
      }
    },
    [boardId],
  );

  const onChange = useCallback(
    (_elements: readonly Element[], _state: AppState, files: BinaryFiles) => {
      if (readOnly) return;
      scheduleFlush();
      uploadNewFiles(files);
    },
    [readOnly, scheduleFlush, uploadNewFiles],
  );

  const onPointerUpdate = useCallback(
    ({ pointer }: { pointer: { x: number; y: number; tool: "pointer" | "laser" } }) => {
      const now = Date.now();
      if (now - lastCursorAt.current < CURSOR_EVERY_MS) return;
      lastCursorAt.current = now;
      getBoardSocket().volatile.emit("board:cursor", {
        boardId,
        x: pointer.x,
        y: pointer.y,
        tool: pointer.tool,
      });
    },
    [boardId],
  );

  if (error) {
    return <p className="grid h-full place-items-center px-6 text-center text-sm text-danger">{error}</p>;
  }
  if (!initial) {
    return <p className="grid h-full place-items-center text-sm text-text-muted">Открываем доску…</p>;
  }

  return (
    <div className="lesson-board h-full" data-paper={paper} style={palette.style} ref={root}>
      {tools &&
        api &&
        createPortal(
          <div className="flex items-center gap-0.5 sm:gap-2">
            {!readOnly && (
              <LessonTools
                api={api}
                boardId={boardId}
                paper={paperState}
                dark={dark}
                onPaper={applyPaper}
                online={online}
              />
            )}
            <FitBoard api={api} />
          </div>,
          tools,
        )}
      <Excalidraw
        gridModeEnabled={paper === "plain" ? undefined : false}
        excalidrawAPI={setApi}
        initialData={{
          elements: initial.elements,
          appState: {
            // Nunito — с кириллицей; рукописные шрифты Excalidraw её не знают
            currentItemFontFamily: FONT_FAMILY.Nunito,
            currentItemRoughness: 0,
            viewBackgroundColor: "transparent",
            ...(!readOnly && !initial.elements.length
              ? {
                  activeTool: {
                    type: "freedraw" as const,
                    locked: false,
                    lastActiveTool: null,
                    customType: null,
                  },
                }
              : {}),
          },
          scrollToContent: true,
        }}
        onChange={onChange}
        onPointerUpdate={onPointerUpdate}
        isCollaborating
        viewModeEnabled={readOnly}
        theme={palette.dark ? "dark" : "light"}
        langCode="ru-RU"
        aiEnabled={false}
        validateEmbeddable={false}
        UIOptions={{
          canvasActions: { loadScene: false, saveToActiveFile: false, toggleTheme: false, export: false },
        }}
      >
        <MainMenu>
          {api && (
            <MainMenu.Item
              icon={<Download size={16} />}
              onSelect={() => void exportPaper(api, paperState, dark)}
            >
              Скачать с фоном (PNG)
            </MainMenu.Item>
          )}
          <MainMenu.DefaultItems.SaveAsImage />
          {!readOnly && <MainMenu.DefaultItems.ClearCanvas />}
          <MainMenu.DefaultItems.Help />
        </MainMenu>
      </Excalidraw>
    </div>
  );
}
