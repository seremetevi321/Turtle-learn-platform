import { lessonAmounts, teacherPayFor } from './pricing';

describe('цены занятий', () => {
  it('доля преподавателя: сумма или процент от цены', () => {
    expect(
      teacherPayFor({
        pricePerLesson: 3000,
        teacherPayType: 'PERCENT',
        teacherPayValue: 60,
      }),
    ).toBe(1800);
    expect(
      teacherPayFor({
        pricePerLesson: 3000,
        teacherPayType: 'FIXED',
        teacherPayValue: 1500,
      }),
    ).toBe(1500);
    expect(
      teacherPayFor({
        pricePerLesson: null,
        teacherPayType: 'PERCENT',
        teacherPayValue: 60,
      }),
    ).toBeNull();
    expect(
      teacherPayFor({
        pricePerLesson: 3000,
        teacherPayType: null,
        teacherPayValue: null,
      }),
    ).toBeNull();
  });

  it('процент считается от цены самого занятия, а не от новой цены пары', () => {
    const pricing = {
      pricePerLesson: 2000,
      teacherPayType: 'PERCENT' as const,
      teacherPayValue: 50,
    };
    expect(
      lessonAmounts({ chargeAmount: 1000, teacherPayAmount: null }, pricing),
    ).toEqual({
      charge: 1000,
      pay: 500,
    });
    expect(
      lessonAmounts({ chargeAmount: null, teacherPayAmount: null }, pricing),
    ).toEqual({
      charge: 2000,
      pay: 1000,
    });
    expect(
      lessonAmounts({ chargeAmount: 1000, teacherPayAmount: 700 }, pricing),
    ).toEqual({
      charge: 1000,
      pay: 700,
    });
  });
});
