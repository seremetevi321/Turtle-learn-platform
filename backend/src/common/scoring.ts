import { ScoreScale } from '@prisma/client';

/**
 * Шкалы и проценты — в одном месте. Раньше SCALE_MAX был скопирован в
 * четыре файла, и расчёт процента в достижениях и статистике мог разойтись.
 */
export const SCALE_MAX: Record<ScoreScale, number> = {
  [ScoreScale.POINTS_100]: 100,
  [ScoreScale.POINTS_5]: 5,
};

/** Максимум работы: при критериях — их сумма, иначе — шкала */
export function workMax(work: {
  maxScore: number | null;
  scale: ScoreScale;
}): number {
  return work.maxScore ?? SCALE_MAX[work.scale];
}

/** Процент от максимума: сравнивать работы на разных шкалах можно только так */
export function percentOf(work: {
  score: number | null;
  maxScore: number | null;
  scale: ScoreScale;
}): number | null {
  if (work.score === null) return null;
  const max = workMax(work);
  if (!max) return null;
  return Math.round((work.score / max) * 100);
}
