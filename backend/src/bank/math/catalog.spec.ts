import { AnswerType } from '@prisma/client';
import { checkAnswer } from '../answer-check';
import { findExam } from '../exams';
import { blocks, mathBank, prototypesForLevel } from './catalog';
import { matching } from './factory';

describe('Математика, 2027', () => {
  const bank = mathBank();
  it('стабильные ID, уникальные условия, ключи и решения', () => {
    expect(new Set(bank.map((t) => t.id)).size).toBe(2120);
    expect(new Set(bank.map((t) => t.condition)).size).toBe(bank.length);
    expect(mathBank().map((t) => t.id)).toEqual(bank.map((t) => t.id));
    for (const t of bank) {
      expect(t.condition + t.solution).not.toMatch(
        /undefined|NaN|Infinity|\$\{/,
      );
      expect(t.solution).toContain(t.answer);
      expect(t.answer).toMatch(
        t.answerType === AnswerType.NUMBER ? /^-?\d+(,\d{1,6})?$/ : /^\d+$/,
      );
      expect(
        checkAnswer(t.answer.replace(',', '.'), t.answer, t.answerType),
      ).toBe(true);
    }
  });
  it.each([
    ['OGE_MATH', 19],
    ['EGE_MATH_PROFILE', 12],
    ['EGE_MATH_BASE', 21],
  ] as const)('%s по всем номерам', (code, count) => {
    const numbers = findExam(code)!.numbers;
    expect(numbers).toHaveLength(count);
    for (const level of ['basic', 'advanced'] as const) {
      const ids = prototypesForLevel(code, level);
      const subset = bank.filter((t) => ids.includes(t.prototype!));
      for (const n of numbers)
        expect(
          subset.filter((t) => t.number === n.number).length,
        ).toBeGreaterThanOrEqual(3);
      if (code === 'OGE_MATH')
        expect(
          blocks.filter((group) =>
            group.every((id) => subset.some((t) => t.id === id)),
          ).length,
        ).toBeGreaterThanOrEqual(3);
    }
    for (const n of numbers) {
      const tasks = bank.filter(
        (t) => t.examCode === code && t.number === n.number,
      );
      expect(tasks.length).toBeGreaterThanOrEqual(40);
      expect(
        new Set(tasks.map((t) => t.prototype)).size,
      ).toBeGreaterThanOrEqual(2);
    }
  });
  it('практический блок содержит все пять номеров одного сюжета', () => {
    const tasks = new Map(bank.map((t) => [t.id, t]));
    expect(blocks).toHaveLength(40);
    for (const block of blocks) {
      const rows = block.map((id) => tasks.get(id)!);
      expect(rows.map((t) => t.number)).toEqual([1, 2, 3, 4, 5]);
      expect(new Set(rows.map((t) => t.condition.split('\n')[0])).size).toBe(1);
    }
  });
  it('данные графиков согласованы с условиями, размеры и площади положительны', () => {
    const illustrated = bank.filter((t) => t.diagram);
    expect(illustrated.length).toBe(260);
    for (const t of illustrated) {
      const data = t.diagram as {
        kind: string;
        values: number[];
        labels: string[];
        width: number;
        height: number;
        intercept: number;
      };
      if (data.kind === 'series') {
        expect(t.condition).toContain(data.values.join(', '));
        expect(data.labels.length).toBe(data.values.length);
        if (t.number === 3) {
          expect(+t.answer).toBe(
            data.values.length === 3
              ? data.values.reduce((a, b) => a + b, 0) / 3
              : Math.max(...data.values) - Math.min(...data.values),
          );
        }
      } else if (data.kind === 'functions') {
        expect(t.condition).toContain(String(data.intercept));
      } else {
        expect(data.width * data.height).toBeGreaterThan(0);
        const answer = Number(t.answer.replace(',', '.'));
        if (data.kind === 'triangle')
          expect(2 * answer).toBe(data.width * data.height);
        if (data.kind === 'midpoint')
          expect(4 * answer ** 2).toBe(data.width ** 2 + data.height ** 2);
        if (data.kind === 'route' && t.number === 3)
          expect(answer).toBe(data.width + data.height);
      }
    }
  });

  it('ключи соответствий восстанавливают исходный порядок', () => {
    for (let i = 0; i < 24; i++) {
      const values = ['А', 'Б', 'В', 'Г'];
      const { choices, key } = matching(values, i);
      const shuffled = choices.split('   ').map((c) => c.slice(3));
      expect([...key].map((n) => shuffled[+n - 1])).toEqual(values);
    }
  });
  it('независимая подстановка в уравнения, проверка логарифмов и вероятностей', () => {
    for (const t of bank) {
      const v = Number(t.answer.replace(',', '.'));
      const nums = t.condition.match(/\d+/g)?.map(Number) ?? [];
      if (t.number === 9 && t.examCode === 'OGE_MATH') {
        if (t.prototype.endsWith(':linear'))
          expect(nums[0] * (v - nums[1])).toBe(nums[2] * v + nums[3]);
        else expect(v * v - nums[1] * v + nums[2]).toBe(0);
      }
      if (t.prototype === 'EGE_MATH_PROFILE:6:log')
        expect(4 * v - nums[2]).toBe(nums[0] ** 2);
      if (t.topic.includes('ероятност')) expect(v >= 0 && v <= 1).toBe(true);
    }
  });
});
