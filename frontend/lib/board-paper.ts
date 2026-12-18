import type { CSSProperties } from "react";
import type { PaperStyle } from "./board";

export const defaultColors = { backgroundColor: null, gridColor: null, gridOpacity: 21 };
export const paperSizes = { grid: 24, large: 40, ruled: 32, plain: 0 };

export function gridGeometry(step: number, x: number, y: number, zoom: number) {
  if (step <= 0 || !Number.isFinite(zoom) || zoom <= 0) return null;
  while (step * zoom < 9) step *= 2;
  return { cell: step * zoom, left: (x % step) * zoom, top: (y % step) * zoom };
}

export function paperPalette(paper: PaperStyle, darkTheme: boolean) {
  const background = paper.backgroundColor ?? (darkTheme ? "#121212" : "#ffffff");
  const rgb = parseInt(background.slice(1), 16);
  const [r, g, b] = [rgb >> 16, (rgb >> 8) & 255, rgb & 255];
  const dark = 0.299 * r + 0.587 * g + 0.114 * b < 135;
  const line = paper.gridColor ?? (dark ? "#c4deff" : "#4375c8");
  const stroke =
    line +
    Math.round((paper.gridOpacity * 255) / 100)
      .toString(16)
      .padStart(2, "0");
  const style = {
    "--paper-bg": background,
    "--line-color": stroke,
    "--cell": paperSizes[paper.paper] + "px",
    color: dark ? "#e5e5e5" : "#1b1b1f",
  } as CSSProperties;
  return { background, line, stroke, dark, style };
}
