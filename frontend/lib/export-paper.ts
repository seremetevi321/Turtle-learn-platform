import { exportToCanvas, getCommonBounds } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { PaperStyle } from "./board";
import { gridGeometry, paperPalette, paperSizes } from "./board-paper";

export async function exportPaper(api: ExcalidrawImperativeAPI, paper: PaperStyle, darkTheme: boolean) {
  const elements = api.getSceneElements();
  if (!elements.length) {
    api.setToast({ message: "Лист пока пуст" });
    return;
  }
  try {
    const palette = paperPalette(paper, darkTheme);
    const padding = 48;
    const [x, y] = getCommonBounds(elements);
    let scale = 1;
    const canvas = await exportToCanvas({
      elements,
      files: api.getFiles(),
      exportPadding: padding,
      appState: { exportBackground: false, exportWithDarkMode: palette.dark },
      getDimensions: (width: number, height: number) => {
        // Ограничиваем расход памяти на длинных тетрадях.
        scale = Math.min(2, 4096 / Math.max(width, height), Math.sqrt(8_000_000 / (width * height)));
        return {
          width: Math.max(1, Math.ceil(width * scale)),
          height: Math.max(1, Math.ceil(height * scale)),
          scale,
        };
      },
    });
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    ctx.resetTransform();
    ctx.filter = "none";
    ctx.globalCompositeOperation = "destination-over";
    const grid = gridGeometry(paperSizes[paper.paper], padding - x, padding - y, scale);
    if (grid) {
      ctx.fillStyle = palette.stroke;
      const weight = Math.max(1, scale);
      for (let top = grid.top; top < canvas.height; top += grid.cell)
        ctx.fillRect(0, Math.round(top), canvas.width, weight);
      if (paper.paper !== "ruled") {
        for (let left = grid.left; left < canvas.width; left += grid.cell)
          ctx.fillRect(Math.round(left), 0, weight, canvas.height);
      }
    }
    ctx.fillStyle = palette.background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
    if (!blob) throw new Error("PNG");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "TurtleLearn.png";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  } catch {
    api.setToast({ message: "Не удалось сохранить лист в PNG. Попробуйте ещё раз." });
  }
}
