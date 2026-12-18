// Проверка готовности после запуска. Не создаёт пользователей и не записывает данные.
import assert from "node:assert/strict";
const [site, api] = process.argv.slice(2);
if (!site || !api)
  throw Error(
    "Укажите URL сайта и API, например node deploy/smoke.mjs http://localhost:3000 http://localhost:4000",
  );
const front = new URL(site).origin;
const back = new URL(api).origin;
async function check(origin, path, status, headers = {}) {
  const r = await fetch(new URL(path, origin), {
    redirect: "manual",
    headers,
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(r.status, status, path + " — неожиданный статус " + r.status);
  console.log(path, r.status);
  return r;
}
const health = await check(back, "/health", 200);
assert.equal((await health.json()).database, "ok");
const login = await check(front, "/login", 200);
assert.ok(
  login.headers.get("content-security-policy")?.includes(back),
  "Проверьте NEXT_PUBLIC_API_URL в сборке сайта",
);
assert.equal(login.headers.get("x-frame-options"), "DENY");
for (const path of [
  "/student/parent",
  "/student/schedule",
  "/teacher/schedule",
  "/teacher/homework/new",
  "/admin/finance",
]) {
  const response = await check(front, path, 200);
  assert.match(response.headers.get("content-type") ?? "", /text\/html/);
  await response.body?.cancel();
}
for (const path of [
  "/student/parent-report",
  "/student/lessons",
  "/teacher/lessons",
]) {
  const r = await check(back, path, 401, { Origin: front });
  assert.equal(r.headers.get("access-control-allow-origin"), front);
  assert.equal(r.headers.get("access-control-allow-credentials"), "true");
}
console.log("Сайт и БД отвечают, закрытые методы требуют входа.");
