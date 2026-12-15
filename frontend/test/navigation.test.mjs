import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const files = ["app", "components", "lib"].flatMap((dir) =>
  readdirSync(join(root, dir), { recursive: true })
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => join(root, dir, name)),
);
const pages = files
  .filter((f) => f.endsWith("page.tsx"))
  .map((f) => relative(join(root, "app"), dirname(f)).split(/[\\/]/).filter(Boolean));
const notifications = join(root, "../backend/src/notifications/notifications.service.ts");
if (existsSync(notifications)) files.push(notifications);

// Проверяем статические ссылки и сегменты шаблонов. Данные API проверяют интеграционные тесты.
test("Ссылки, меню, переходы и уведомления ведут на существующие страницы", (t) => {
  const missing = [];
  let checked = 0;
  for (const file of files) {
    const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
    function inspect(node) {
      if (!node) return;
      if (ts.isJsxExpression(node)) return inspect(node.expression);
      if (ts.isConditionalExpression(node)) {
        inspect(node.whenTrue);
        inspect(node.whenFalse);
        return;
      }
      const path = ts.isTemplateExpression(node)
        ? node.head.text + node.templateSpans.map((s) => "_" + s.literal.text).join("")
        : ts.isStringLiteralLike(node)
          ? node.text
          : "";
      if (!/^\/(?!\/)/.test(path)) return;
      const clean = path.split(/[?#]/)[0];
      const parts = clean.split("/").filter(Boolean);
      checked++;
      if (
        pages.some((p) => p.length === parts.length && p.every((s, i) => s.startsWith("[") || s === parts[i]))
      )
        return;
      if (!existsSync(join(root, "public", clean))) missing.push(relative(root, file) + " → " + path);
    }
    function visit(node) {
      if ((ts.isJsxAttribute(node) || ts.isPropertyAssignment(node)) && node.name.getText() === "href")
        inspect(node.initializer);
      if (
        ts.isCallExpression(node) &&
        /^(?:router\.(?:push|replace)|redirect)$/.test(node.expression.getText())
      )
        inspect(node.arguments[0]);
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  t.diagnostic(`Страниц: ${pages.length}. Проверено ссылок: ${checked}.`);
  assert.ok(checked > 0);
  assert.deepEqual(missing, []);
});
