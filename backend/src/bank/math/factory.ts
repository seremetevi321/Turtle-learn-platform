import { createHash } from 'crypto';
import { AnswerType, Prisma } from '@prisma/client';
import { examNumber } from '../exams';

export type MathExam = 'EGE_MATH_PROFILE' | 'EGE_MATH_BASE' | 'OGE_MATH';
export const decimal = (n: number) => String(+n.toFixed(8)).replace('.', ',');
export const variants = 20;

type Diagram =
  | { kind: 'series'; values: number[]; labels: string[]; unit: string }
  | { kind: 'functions'; curved: boolean; intercept: number; slope: number }
  | { kind: 'route' | 'triangle' | 'midpoint'; width: number; height: number };

// Формула и её числовые параметры задаются вместе. ID не содержит ключа.
// Версию уже выпущенного шаблона не меняем задним числом.
export function writer(
  rows: Prisma.BankTaskCreateManyInput[],
  examCode: MathExam,
  index: number,
) {
  return (
    number: number,
    kind: string,
    condition: string,
    answer: number | string,
    solution: string,
    answerType: AnswerType = AnswerType.NUMBER,
    diagram?: Diagram,
  ) => {
    const topic = examNumber(examCode, number)?.topic;
    if (!topic) throw new Error('Нет темы для ' + examCode + '/' + number);
    const prototype = [examCode, number, kind].join(':');
    const hash = createHash('sha256')
      .update(prototype + ':' + index)
      .digest('hex')
      .slice(0, 24);
    const key = typeof answer === 'number' ? decimal(answer) : answer;
    rows.push({
      id: 'tlmath27-' + hash,
      examCode,
      number,
      prototype,
      topic,
      condition,
      answer: key,
      answerType,
      solution: solution + ' Ответ: ' + key + '.',
      source: 'TurtleLearn · Авторское задание · КИМ 2027',
      diagram,
      images: [],
      attachments: [],
    });
  };
}
export type Add = ReturnType<typeof writer>;

// Перестановка позиций в заданиях на соответствие, включая ведущую единицу.
export function matching(items: string[], index: number) {
  const pos = items.map((_, i) => i);
  let seed = index;
  for (let k = pos.length; k > 1; k--) {
    const j = seed % k;
    [pos[k - 1], pos[j]] = [pos[j], pos[k - 1]];
    seed = Math.floor(seed / k);
  }
  return {
    choices: pos.map((i, k) => `${k + 1}) ${items[i]}`).join('   '),
    key: items.map((_, i) => pos.indexOf(i) + 1).join(''),
  };
}

export function statements(
  add: Add,
  number: number,
  index: number,
  kind: string,
  prompt: string,
  facts: [string, boolean][],
  reasoning: string,
) {
  const { choices, key } = matching(
    facts.map(([s]) => s),
    index,
  );
  const correct = facts
    .flatMap(([, yes], i) => (yes ? [key[i]] : []))
    .sort()
    .join('');
  add(
    number,
    kind,
    prompt + '\nУкажите номера всех верных утверждений.\n' + choices,
    correct,
    reasoning,
    AnswerType.DIGITS_ANY,
  );
}
