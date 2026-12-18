"use client";

import { useEffect, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { Scan, PenLine, Ruler } from "lucide-react";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { BoardPaper } from "@/lib/board";

import { paperPalette, paperSizes, gridGeometry } from "@/lib/board-paper";
import { PaperPicker } from "./paper-picker";

type Paper = BoardPaper["paper"];

// Размер и начало разметки заданы в координатах рисунка, а не окна.
// Штрихи пера остаются свободными, без привязки к ближайшему узлу.
export function usePaper(
  api: ExcalidrawImperativeAPI | null,
  root: RefObject<HTMLDivElement | null>,
  paper: Paper,
) {
  useEffect(() => {
    if (!api || !root.current) return;
    const node = root.current;
    const state = api.getAppState();
    const step = paperSizes[paper];
    if (state.viewBackgroundColor !== "transparent")
      api.updateScene({
        appState: { viewBackgroundColor: "transparent" },
        captureUpdate: CaptureUpdateAction.NEVER,
      });
    function align(x: number, y: number, zoom: AppState["zoom"]) {
      const grid = gridGeometry(step, x, y, zoom.value);
      if (!grid) return;
      node.style.setProperty("--cell", grid.cell + "px");
      node.style.setProperty("--left", grid.left + "px");
      node.style.setProperty("--top", grid.top + "px");
    }
    align(state.scrollX, state.scrollY, state.zoom);
    const stopScroll = api.onScrollChange(align);
    // Очистка холста в Excalidraw сбрасывает цвет. Общий лист должен остаться видимым.
    const stopChange = api.onChange((_, next) => {
      if (next.viewBackgroundColor !== "transparent") {
        api.updateScene({
          appState: { viewBackgroundColor: "transparent" },
          captureUpdate: CaptureUpdateAction.NEVER,
        });
      }
    });
    return () => {
      stopScroll();
      stopChange();
    };
  }, [api, root, paper]);
}

// Shift нажат до начала штриха. Линию рисует сам Excalidraw, поэтому
// сохраняются история отмен, совместное редактирование и углы с шагом 15°.
export function useShiftLine(
  api: ExcalidrawImperativeAPI | null,
  root: RefObject<HTMLDivElement | null>,
  readOnly: boolean,
) {
  useEffect(() => {
    if (!api || readOnly || !root.current) return;
    const node = root.current;
    let stroke: { id: number; locked: boolean; roughness: number } | undefined;
    let frame = 0;
    const start = (e: PointerEvent) => {
      if (
        stroke ||
        !e.shiftKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        !e.isPrimary ||
        e.button !== 0 ||
        !(e.target instanceof HTMLCanvasElement) ||
        !e.target.classList.contains("interactive")
      )
        return;
      const state = api.getAppState();
      if (
        state.activeTool.type !== "freedraw" ||
        state.viewModeEnabled ||
        state.editingTextElement ||
        state.newElement
      )
        return;
      stroke = { id: e.pointerId, locked: state.activeTool.locked, roughness: state.currentItemRoughness };
      flushSync(() => {
        api.updateScene({ appState: { currentItemRoughness: 0 }, captureUpdate: CaptureUpdateAction.NEVER });
        api.setActiveTool({ type: "line", locked: true });
      });
    };
    const end = (e: PointerEvent | Event) => {
      if (!stroke || ("pointerId" in e && e.pointerId !== stroke.id)) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const previous = stroke;
        stroke = undefined;
        if (!previous) return;
        const state = api.getAppState();
        api.updateScene({
          appState: { currentItemRoughness: previous.roughness },
          captureUpdate: CaptureUpdateAction.NEVER,
        });
        if (state.activeTool.type === "line" || state.activeTool.type === "selection")
          api.setActiveTool({ type: "freedraw", locked: previous.locked });
      });
    };
    node.addEventListener("pointerdown", start, true);
    window.addEventListener("pointerup", end, true);
    window.addEventListener("pointercancel", end, true);
    window.addEventListener("blur", end);
    return () => {
      cancelAnimationFrame(frame);
      node.removeEventListener("pointerdown", start, true);
      window.removeEventListener("pointerup", end, true);
      window.removeEventListener("pointercancel", end, true);
      window.removeEventListener("blur", end);
    };
  }, [api, root, readOnly]);
}

export function FitBoard({ api }: { api: ExcalidrawImperativeAPI }) {
  return (
    <button
      type="button"
      className="grid size-10 place-items-center rounded-xl hover:bg-surface-muted"
      title="Показать всё"
      aria-label="Показать всё"
      onClick={() => {
        const elements = api.getSceneElements();
        if (!elements.length) {
          api.setToast({ message: "Лист пока пуст" });
          return;
        }
        api.scrollToContent(elements, { fitToViewport: true, viewportZoomFactor: 0.78, maxZoom: 1.5 });
      }}
    >
      <Scan size={18} />
    </button>
  );
}
export function LessonTools({
  api,
  boardId,
  paper,
  dark,
  onPaper,
  online,
}: {
  api: ExcalidrawImperativeAPI;
  boardId: string;
  paper: BoardPaper;
  dark: boolean;
  onPaper: (value: BoardPaper) => void;
  online: boolean;
}) {
  const darkInk = paperPalette(paper, dark).dark;
  const [active, setActive] = useState(() => api.getAppState().activeTool.type);
  const [color, setColor] = useState(() => api.getAppState().currentItemStrokeColor);
  useEffect(() => {
    let tool = api.getAppState().activeTool.type;
    let ink = api.getAppState().currentItemStrokeColor;
    return api.onChange((_, state) => {
      if (tool !== state.activeTool.type) {
        tool = state.activeTool.type;
        setActive(tool);
      }
      if (ink !== state.currentItemStrokeColor) {
        ink = state.currentItemStrokeColor;
        setColor(ink);
      }
    });
  }, [api]);
  const draw = (type: "freedraw" | "line", ink?: string) => {
    api.setActiveTool({ type, locked: type === "line" });
    api.updateScene({
      appState: {
        currentItemRoughness: 0,
        currentItemStrokeColor: ink ?? api.getAppState().currentItemStrokeColor,
      },
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  };
  const button =
    "inline-flex items-center gap-1.5 rounded-xl h-10 px-2.5 hover:bg-surface-muted aria-pressed:bg-primary/10 aria-pressed:text-primary";
  return (
    <div className="flex items-center gap-0.5 sm:gap-2 text-sm font-semibold">
      <span className="hidden xl:block text-xs text-text-muted font-normal mr-2">
        Перо + Shift для прямой
      </span>
      <div className="hidden md:flex items-center gap-0.5 mr-1">
        {(
          [
            ["#1b1b1f", darkInk ? "Белый" : "Чёрный"],
            ["#3454d1", "Синий"],
            ["#dc3545", "Красный"],
            ["#108354", "Зелёный"],
          ] as const
        ).map(([ink, label]) => (
          <button
            key={ink}
            type="button"
            className="grid place-items-center size-8 rounded-full hover:bg-surface-muted"
            title={label + " маркер"}
            aria-label={label + " маркер"}
            aria-pressed={active === "freedraw" && color === ink}
            onClick={() => draw("freedraw", ink)}
          >
            <span
              className={`size-4 rounded-full border border-foreground/10 ${active === "freedraw" && color === ink ? "ring-2 ring-offset-2 ring-primary ring-offset-surface" : ""}`}
              style={{ backgroundColor: ink, filter: darkInk ? "invert(93%) hue-rotate(180deg)" : undefined }}
            />
          </button>
        ))}
      </div>
      <button
        type="button"
        className={button}
        title="Перо · удерживайте Shift перед штрихом для прямой"
        aria-label="Перо"
        aria-pressed={active === "freedraw"}
        onClick={() => draw("freedraw")}
      >
        <PenLine size={17} />
        <span className="hidden lg:inline">Перо</span>
      </button>
      <button
        type="button"
        className={button}
        title="Прямая · проведите от начала до конца"
        aria-label="Прямая"
        aria-pressed={active === "line"}
        onClick={() => draw(active === "line" ? "freedraw" : "line")}
      >
        <Ruler size={18} />
        <span className="hidden lg:inline">Прямая</span>
      </button>
      <PaperPicker boardId={boardId} paper={paper} dark={dark} online={online} onPaper={onPaper} />
    </div>
  );
}
