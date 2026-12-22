import { BankTask, Prisma } from '@prisma/client';

// У выданной работы неизменны и условие, и ключ. Поля владельца и
// внутренние идентификаторы импорта в снимок не входят.
export function snapshotTask(t: BankTask) {
  return {
    id: t.id,
    examCode: t.examCode,
    number: t.number,
    topic: t.topic,
    condition: t.condition,
    diagram: t.diagram,
    images: t.images,
    attachments: t.attachments,
    answerType: t.answerType,
    answer: t.answer,
    solution: t.solution,
    hint: t.hint,
  };
}

export function readSnapshot(value: Prisma.JsonValue) {
  return value as unknown as ReturnType<typeof snapshotTask> | null;
}

export function studentSnapshot(value: Prisma.JsonValue, submitted: boolean) {
  const snapshot = readSnapshot(value);
  if (!snapshot) return null;
  const {
    id,
    examCode,
    number,
    topic,
    condition,
    diagram,
    images,
    attachments,
    answerType,
  } = snapshot;
  return {
    id,
    examCode,
    number,
    topic,
    condition,
    diagram,
    images,
    attachments,
    answerType,
    ...(submitted
      ? {
          answer: snapshot.answer,
          solution: snapshot.solution,
          hint: snapshot.hint,
        }
      : {}),
  };
}
