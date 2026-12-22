import { AnswerType } from '@prisma/client';
import { createHash } from 'crypto';
import * as katex from 'katex';
import { checkAnswer, parseNumber } from './answer-check';

export function answerError(answer: string, type: AnswerType) {
  if (!answer.trim() || answer.length > 500)
    return 'Укажите ответ длиной до 500 символов';
  for (const item of answer.split('|').map((v) => v.trim())) {
    if (!item || !checkAnswer(item, item, type))
      return 'Проверьте варианты ответа и разделители';
    if (
      type === 'NUMBER' &&
      (parseNumber(item) === null || /\d\s+\d/.test(item))
    )
      return 'Для типа «Число» укажите одно число';
    if ((type === 'DIGITS' || type === 'DIGITS_ANY') && !/^\d+$/.test(item))
      return 'Запишите цифры подряд без разделителей';
  }
  return null;
}
export function formulaError(...texts: (string | null | undefined)[]) {
  for (const text of texts) {
    if (!text?.includes('$')) continue;
    const pattern = /\$\$([\s\S]+?)\$\$|(?<!\\)\$([^$\n]+?)(?<!\\)\$/g;
    if (/(?<!\\)\$/.test(text.replace(pattern, '')))
      return 'Проверьте парные знаки $ в формулах';
    for (const m of text.matchAll(pattern)) {
      try {
        katex.renderToString(m[1] ?? m[2], {
          displayMode: !!m[1],
          throwOnError: true,
          trust: false,
          maxSize: 20,
          maxExpand: 500,
          output: 'html',
          strict: 'ignore',
        });
      } catch {
        return 'Проверьте запись LaTeX в формуле ' + m[0].slice(0, 70);
      }
    }
  }
  return null;
}

export function fingerprints(
  exam: string,
  number: number,
  condition: string,
  media: string[] = [],
) {
  const text = condition.normalize('NFC').replace(/\s+/g, ' ').trim();
  const hash = (s: string) =>
    createHash('sha256')
      .update(JSON.stringify([exam, number, s, ...media]))
      .digest('hex');
  return {
    fingerprint: hash(text),
    shape:
      text.length >= 12 ? hash(text.replace(/\d+(?:[.,]\d+)?/g, '#')) : null,
  };
}
