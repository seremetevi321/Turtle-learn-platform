import { PayType } from '@prisma/client';

export interface LinkPricing {
  pricePerLesson: number | null;
  teacherPayType: PayType | null;
  teacherPayValue: number | null;
}

/** Сколько получает преподаватель за одно занятие при этих ценах */
export function teacherPayFor(pricing: LinkPricing): number | null {
  if (pricing.teacherPayValue === null || !pricing.teacherPayType) return null;
  if (pricing.teacherPayType === PayType.FIXED) return pricing.teacherPayValue;
  if (pricing.pricePerLesson === null) return null;
  return Math.round((pricing.pricePerLesson * pricing.teacherPayValue) / 100);
}

/**
 * Суммы по занятию: снимок, сделанный при проведении, а если его нет —
 * по текущим ценам пары. null — цены ещё не заданы руководителем.
 */
export function lessonAmounts(
  lesson: { chargeAmount: number | null; teacherPayAmount: number | null },
  pricing: LinkPricing,
) {
  const charge = lesson.chargeAmount ?? pricing.pricePerLesson;
  // Процент — от того, сколько стоило именно это занятие, а не от
  // нынешней цены пары: иначе смена цены задним числом меняла бы долю
  return {
    charge,
    pay:
      lesson.teacherPayAmount ??
      teacherPayFor({ ...pricing, pricePerLesson: charge }),
  };
}

/**
 * Снимок цен при проведении занятия: сколько оно стоит ученику и сколько
 * за него положено преподавателю. Смена цен потом не меняет проведённое.
 */
export function completionSnapshot(pricing: LinkPricing) {
  return {
    chargeAmount: pricing.pricePerLesson,
    teacherPayAmount: teacherPayFor(pricing),
  };
}

/** Какие поля пары нужны для снимка цен */
export const PRICING_SELECT = {
  pricePerLesson: true,
  teacherPayType: true,
  teacherPayValue: true,
} as const;
