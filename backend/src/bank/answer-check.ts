import { AnswerType } from '@prisma/client';

/**
 * Автопроверка краткого ответа.
 *
 * Ученик пишет ответ как на бланке, а в бланке «0,5», «0.5» и «,5» — одно
 * и то же число. Поэтому сравниваются не строки, а нормализованные значения.
 * Несколько допустимых ответов в банке записываются через «|».
 */

const MINUS = /[−–—]/g; // «−», «–», «—» → «-»

function normalizeSpaces(value: string) {
  return value.replace(/ /g, ' ').trim();
}

function numericString(raw: string) {
  return normalizeSpaces(raw)
    .replace(MINUS, '-')
    .replace(/\s+/g, '')
    .replace(/,/g, '.');
}

/** «−0,5» → -0.5; «3/4» → 0.75; не число → null */
export function parseNumber(raw: string): number | null {
  const value = numericString(raw);
  if (!value || value.length > 500) return null;
  const fraction = value.match(/^(-?\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
  if (fraction) {
    const denominator = Number(fraction[2]);
    const numerator = Number(fraction[1]);
    const result = numerator / denominator;
    if (result === 0 && /[1-9]/.test(fraction[1])) return null;
    return Number.isFinite(numerator) &&
      Number.isFinite(denominator) &&
      Number.isFinite(result)
      ? result
      : null;
  }
  if (!/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e-?\d+)?$/i.test(value)) return null;
  const number = Number(value);
  if (number === 0 && /[1-9]/.test(value.split(/e/i)[0])) return null;
  return Number.isFinite(number) ? number : null;
}

// Даже после нормализации Number округляет соседние большие целые,
// а 0.3 / 0.1 даёт 2.999… . Для оценки сохраняем точную дробь.
type Rational = readonly [bigint, bigint];

function decimal(value: string): Rational {
  const [mantissa, power = '0'] = value.split(/e/i);
  const [whole, fraction = ''] = mantissa.split('.');
  const digits = BigInt(whole + fraction);
  if (!digits) return [0n, 1n];
  // Для ненулевой конечной записи длиной до 500 знаков показатель ограничен parseNumber.
  const scale = BigInt(fraction.length - Number(power));
  return scale < 0n ? [digits * 10n ** -scale, 1n] : [digits, 10n ** scale];
}

function rational(raw: string): Rational | null {
  if (parseNumber(raw) === null) return null;
  const [num, den = '1'] = numericString(raw).split('/');
  const [a, b] = decimal(num);
  const [c, d] = decimal(den);
  return [a * d, b * c];
}

function sameNumber(a: Rational, b: Rational) {
  return a[0] * b[1] === b[0] * a[1];
}

export function normalizeText(raw: string) {
  return normalizeSpaces(raw)
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[«»"']/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[.;]+$/, '');
}

/** Последовательность символов без разделителей: «1, 3 2» → «132» */
function compact(raw: string) {
  return normalizeText(raw).replace(/[\s,;.\-–—/]+/g, '');
}

function numberList(raw: string): Rational[] | null {
  const parts = normalizeSpaces(raw)
    .replace(MINUS, '-')
    .split(/[\s;]+/)
    .filter(Boolean);
  const numbers = parts.map(rational);
  return numbers.some((n) => n === null) ? null : (numbers as Rational[]);
}

function matchesOne(given: string, expected: string, type: AnswerType) {
  switch (type) {
    case AnswerType.NUMBER: {
      const a = rational(given);
      const b = rational(expected);
      if (b !== null) return a !== null && sameNumber(a, b);
      // В банке иногда число записано текстом — тогда сравниваем как текст
      return normalizeText(given) === normalizeText(expected);
    }
    case AnswerType.TEXT:
      return normalizeText(given) === normalizeText(expected);
    case AnswerType.DIGITS:
      return compact(given) === compact(expected);
    case AnswerType.DIGITS_ANY: {
      const sort = (s: string) => [...compact(s)].sort().join('');
      return sort(given) === sort(expected);
    }
    case AnswerType.NUMBER_LIST: {
      const a = numberList(given);
      const b = numberList(expected);
      if (!a || !b || !b.length) return false;
      return a.length === b.length && a.every((n, i) => sameNumber(n, b[i]));
    }
  }
}

export function splitAnswers(answer: string) {
  return answer
    .split('|')
    .map((a) => a.trim())
    .filter(Boolean);
}

export function checkAnswer(
  given: string | null | undefined,
  answer: string,
  type: AnswerType,
): boolean {
  if (!given || !normalizeSpaces(given)) return false;
  return splitAnswers(answer).some((expected) =>
    matchesOne(given, expected, type),
  );
}

/**
 * Тип ответа, если в таблице его не указали: все варианты — числа → NUMBER,
 * иначе текст. Цифровые последовательности («132») тоже числа: сравнение
 * как чисел их не портит, кроме ведущих нулей — для них нужен DIGITS явно.
 */
export function guessAnswerType(answer: string): AnswerType {
  const variants = splitAnswers(answer);
  // «12 345» в ответе банка — это пара чисел (информатика), а не тысячи
  if (variants.some((v) => /\d\s+-?\d/.test(v))) {
    return AnswerType.NUMBER_LIST;
  }
  if (variants.length && variants.every((v) => parseNumber(v) !== null)) {
    return variants.some((v) => /^0\d/.test(v.trim()))
      ? AnswerType.DIGITS
      : AnswerType.NUMBER;
  }
  return AnswerType.TEXT;
}

/** «цифры в любом порядке», «число», «NUMBER» → тип ответа */
export function answerTypeFromText(raw: string): AnswerType | undefined {
  const text = raw.trim().toLowerCase();
  if (!text) return undefined;
  const upper = raw.trim().toUpperCase();
  if (upper in AnswerType) return upper as AnswerType;
  if (/любом|набор|порядок не/.test(text)) return AnswerType.DIGITS_ANY;
  if (/цифр|последоват|соответств/.test(text)) return AnswerType.DIGITS;
  if (/несколько чисел|чисел|список|пара/.test(text)) {
    return AnswerType.NUMBER_LIST;
  }
  if (/числ|десятич|дробь/.test(text)) return AnswerType.NUMBER;
  if (/слов|текст|строк/.test(text)) return AnswerType.TEXT;
  return undefined;
}
