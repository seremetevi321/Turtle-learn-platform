/**
 * Каталог экзаменов для банка заданий.
 *
 * В банк попадают только задания с кратким ответом — их можно проверить
 * автоматически. Вторая часть (развёрнутое решение) остаётся в спецработах
 * с проверкой по критериям.
 *
 * Баллы — первичные, как в КИМ: в тренировке ученик видит ту же «цену»
 * задания, что и на экзамене.
 */
export interface ExamNumber {
  number: number;
  points: number;
  topic?: string;
}

export interface ExamDef {
  code: string;
  title: string;
  subject: 'Математика' | 'Информатика';
  numbers: ExamNumber[];
}

const ones = (from: number, to: number, topics: Record<number, string> = {}) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({
    number: from + i,
    points: 1,
    topic: topics[from + i],
  }));

export const EXAMS: ExamDef[] = [
  {
    code: 'EGE_MATH_PROFILE',
    title: 'ЕГЭ, профильная математика',
    subject: 'Математика',
    // Часть 1 по актуальной структуре КИМ (сборник ФИПИ от 28.08.2026):
    // 13 заданий с кратким ответом, №6 — случайные величины, №13 — финансы
    numbers: ones(1, 13, {
      1: 'Планиметрия',
      2: 'Векторы',
      3: 'Стереометрия',
      4: 'Теория вероятностей',
      5: 'Вероятности сложных событий',
      6: 'Случайные величины',
      7: 'Уравнения',
      8: 'Вычисления и преобразования',
      9: 'Производная и её график',
      10: 'Задачи с прикладным содержанием',
      11: 'Текстовые задачи',
      12: 'Анализ графика',
      13: 'Финансовые задачи',
    }),
  },
  {
    code: 'EGE_MATH_BASE',
    title: 'ЕГЭ, базовая математика',
    subject: 'Математика',
    numbers: ones(1, 21),
  },
  {
    code: 'OGE_MATH',
    title: 'ОГЭ, математика',
    subject: 'Математика',
    numbers: ones(1, 19, {
      1: 'Практическая задача',
      2: 'Практическая задача',
      3: 'Практическая задача',
      4: 'Практическая задача',
      5: 'Практическая задача',
      6: 'Вычисления',
      7: 'Числа на прямой',
      8: 'Степени и корни',
      9: 'Уравнения',
      10: 'Теория вероятностей',
      11: 'Графики функций',
      12: 'Расчёты по формулам',
      13: 'Неравенства',
      14: 'Прогрессии',
      15: 'Треугольники',
      16: 'Окружность',
      17: 'Четырёхугольники',
      18: 'Фигуры на клетчатой бумаге',
      19: 'Анализ геометрических утверждений',
    }),
  },
  {
    code: 'EGE_INF',
    title: 'ЕГЭ, информатика',
    subject: 'Информатика',
    numbers: ones(1, 27).map((n) => (n.number >= 26 ? { ...n, points: 2 } : n)),
  },
  {
    code: 'OGE_INF',
    title: 'ОГЭ, информатика',
    subject: 'Информатика',
    numbers: ones(1, 12),
  },
];

const BY_CODE = new Map(EXAMS.map((e) => [e.code, e]));

export function findExam(code: string): ExamDef | undefined {
  return BY_CODE.get(code);
}

export function examNumber(
  code: string,
  number: number,
): ExamNumber | undefined {
  return findExam(code)?.numbers.find((n) => n.number === number);
}

/**
 * Экзамен из того, как его записали в таблице: код (EGE_MATH_PROFILE)
 * или по-человечески — «ЕГЭ профиль», «огэ», «ЕГЭ база» + предмет.
 */
export function examFromText(
  examText: string,
  subjectText = '',
): ExamDef | undefined {
  const direct = findExam(examText.trim().toUpperCase());
  if (direct) return direct;

  const text = `${examText} ${subjectText}`.toLowerCase();
  const informatics = /инф/.test(text);
  if (/огэ|oge/.test(text)) {
    return findExam(informatics ? 'OGE_INF' : 'OGE_MATH');
  }
  if (/егэ|ege/.test(text)) {
    if (informatics) return findExam('EGE_INF');
    return findExam(
      /баз|base/.test(text) ? 'EGE_MATH_BASE' : 'EGE_MATH_PROFILE',
    );
  }
  return undefined;
}
