import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ProfileResolverService } from '../common/profile-resolver.service';
import { SpecialWorkStatus } from '@prisma/client';
import { percentOf } from '../common/scoring';

export interface Achievement {
  id: string;
  emoji: string;
  title: string;
  description: string;
  achieved: boolean;
  progressLabel: string;
}

@Injectable()
export class AchievementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfileResolverService,
  ) {}

  /**
   * Достижения строятся ТОЛЬКО по результатам спецработ (пробники/контрольные/
   * проверочные) — обычные домашки в расчёт не идут, по требованию продукта.
   */
  async getForStudent(studentUserId: string): Promise<Achievement[]> {
    const studentId = await this.profiles.getStudentProfileId(studentUserId);

    const [checkedWorks, goals] = await Promise.all([
      this.prisma.specialWork.findMany({
        where: { studentId, status: SpecialWorkStatus.CHECKED },
        orderBy: { checkedAt: 'asc' },
        select: {
          score: true,
          maxScore: true,
          scale: true,
          type: true,
          checkedAt: true,
        },
      }),
      this.prisma.goal.findMany({
        where: { studentId, targetScore: { not: null } },
        select: { targetScore: true },
      }),
    ]);

    // Максимум берём из самой работы: у работы с критериями он равен сумме
    // критериев, а не 100 и не 5 — иначе проценты несопоставимы
    const percentages = checkedWorks
      .map((w) => percentOf(w))
      .filter((p): p is number => p !== null);

    const count = percentages.length;
    const avg =
      count > 0
        ? Math.round(percentages.reduce((a, b) => a + b, 0) / count)
        : 0;
    const best = count > 0 ? Math.max(...percentages) : 0;
    const improved = count >= 2 && percentages[count - 1] > percentages[0];

    // Цель ученик ставит в баллах стобалльной шкалы («сдать на 85»), поэтому
    // результат пробника приводим к проценту от его собственного максимума
    const mockExamScores = checkedWorks
      .filter((w) => w.type === 'MOCK_EXAM')
      .map((w) => percentOf(w))
      .filter((p): p is number => p !== null);
    const bestMockScore =
      mockExamScores.length > 0 ? Math.max(...mockExamScores) : 0;
    const closestTarget = goals
      .map((g) => g.targetScore as number)
      .sort((a, b) => a - b)[0];
    const targetReached = !!closestTarget && bestMockScore >= closestTarget;

    return [
      {
        id: 'first-special-work',
        emoji: '🌱',
        title: 'Первая спецработа',
        description:
          'Сдать и получить оценку за первую спецработу (пробник/контрольную/проверочную)',
        achieved: count >= 1,
        progressLabel: count >= 1 ? 'Готово' : '0 из 1',
      },
      {
        id: 'confident-average',
        emoji: '⭐',
        title: 'Уверенный средний балл',
        description: 'Средний результат по спецработам не ниже 50%',
        achieved: count > 0 && avg >= 50,
        progressLabel: count > 0 ? `${avg}%` : 'Пока нет данных',
      },
      {
        id: 'excellent-result',
        emoji: '🎯',
        title: 'Отличный результат',
        description: 'Хотя бы одна спецработа выполнена на 80% и выше',
        achieved: best >= 80,
        progressLabel:
          count > 0 ? `Лучший результат: ${best}%` : 'Пока нет данных',
      },
      {
        id: 'progress-visible',
        emoji: '📈',
        title: 'Прогресс налицо',
        description: 'Последняя спецработа результативнее первой',
        achieved: improved,
        progressLabel:
          count >= 2
            ? `${percentages[0]}% → ${percentages[count - 1]}%`
            : 'Нужно ≥ 2 работы',
      },
      {
        id: 'target-reached',
        emoji: '🏆',
        title: 'Цель по баллу достигнута',
        description:
          'Лучший результат пробника достиг заявленного в цели балла',
        achieved: targetReached,
        progressLabel: closestTarget
          ? `${bestMockScore} из ${closestTarget}`
          : 'Укажите целевой балл в разделе «Цели»',
      },
    ];
  }
}
