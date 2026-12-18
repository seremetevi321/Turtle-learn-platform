import { api } from "./api";
export type Work = {
  id: string;
  title: string;
  teacher: { id: string; fullName: string };
  status: "ASSIGNED" | "OVERDUE" | "SUBMITTED" | "CHECKED";
  createdAt: string;
  submittedAt: string | null;
  dueAt: string | null;
  score: number | null;
  maxScore: number | null;
  grade?: string | null;
  topics?: string[];
  type?: "MOCK_EXAM" | "TEST" | "QUIZ";
  subject?: string | null;
  percent?: number | null;
  checkedAt?: string | null;
};
export type FamilyLesson = {
  id: string;
  subject: string | null;
  teacher: string;
  startAt: string;
  endAt: string;
  status: "SCHEDULED" | "COMPLETED" | "CANCELLED";
  movedFrom: string | null;
  cost: number | null;
  covered: number | null;
};
export type Report = {
  student: { fullName: string; grade: string | null };
  asOf: string;
  homework: Work[];
  works: Work[];
  training: Work[];
  lessons: FamilyLesson[];
  totals: { charged: number; received: number; balance: number };
  payments: { id: string; amount: number; paidAt: string }[];
};
export const getReport = () => api.get<Report>("/student/parent-report").then((r) => r.data);
export const submitted = (w: Work) => w.status === "SUBMITTED" || w.status === "CHECKED";
export function workState(w: Work, now: number) {
  if (submitted(w)) return w.status === "CHECKED" ? "Проверено" : "Сдано";
  return w.status === "OVERDUE" || (w.dueAt && Date.parse(w.dueAt) < now) ? "Просрочено" : "Назначено";
}
export function workRatio(w: Work) {
  if (!submitted(w)) return null;
  if (w.score !== null && w.maxScore) return Math.round((100 * w.score) / w.maxScore);
  if (w.grade && /^[2-5][+-]?$/.test(w.grade.trim())) return parseInt(w.grade) * 20;
  return null;
}
export function topicResults(works: Work[]) {
  const topics = new Map<string, number[]>();
  for (const work of works) {
    const pct = workRatio(work);
    if (pct === null) continue;
    for (const name of new Set(work.topics)) {
      const results = topics.get(name) ?? [];
      results.push(pct);
      topics.set(name, results);
    }
  }
  return [...topics]
    .map(([name, scores]) => ({
      name,
      count: scores.length,
      percent: Math.round(scores.reduce((sum, n) => sum + n, 0) / scores.length),
    }))
    .sort((a, b) => a.percent - b.percent);
}
export const outstanding = (l: FamilyLesson) => l.cost !== null && l.cost > (l.covered ?? 0);
export function coverage(l: FamilyLesson) {
  if (l.status === "CANCELLED") return "Отменено";
  if (l.status === "SCHEDULED") return "Без начисления";
  if (l.cost === null) return "Цена не задана";
  if (l.cost === 0) return "Бесплатно";
  if (!outstanding(l)) return "Оплачено";
  return l.covered ? "Частично" : "Не оплачено";
}
