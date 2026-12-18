import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const { outputText } = ts.transpileModule(
  readFileSync(new URL("../lib/board-paper.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } },
);
const { paperPalette, defaultColors, gridGeometry } = await import(
  "data:text/javascript," + encodeURIComponent(outputText)
);
const paper = { paper: "grid", ...defaultColors };

test("Явный фон и цвет разметки одинаковы при разных темах сайта", () => {
  const custom = { ...paper, backgroundColor: "#164637", gridColor: "#abcdef", gridOpacity: 100 };
  assert.deepEqual(paperPalette(custom, false), paperPalette(custom, true));
  assert.equal(paperPalette(custom, false).dark, true);
  assert.equal(paperPalette(custom, false).stroke, "#abcdefff");
  assert.equal(paperPalette({ ...custom, gridOpacity: 0 }, true).stroke, "#abcdef00");
});

test("После сброса фон и линии следуют теме, тёмным фонам соответствует светлое перо", () => {
  assert.equal(paperPalette(paper, false).background, "#ffffff");
  assert.equal(paperPalette(paper, true).dark, true);
  assert.equal(paperPalette({ ...paper, backgroundColor: "#ffffff" }, true).dark, false);
  assert.notEqual(paperPalette(paper, false).line, paperPalette(paper, true).line);
});

test("Сетка перемещается вместе с рисунком и разрежается при уменьшении", () => {
  assert.equal(gridGeometry(0, 0, 0, 1), null);
  assert.equal(gridGeometry(24, 0, 0, 0), null);
  assert.deepEqual(gridGeometry(24, -27, 49, 2), { cell: 48, left: -6, top: 2 });
  assert.deepEqual(gridGeometry(24, 36, -21, 0.25), { cell: 12, left: 9, top: -5.25 });
});
