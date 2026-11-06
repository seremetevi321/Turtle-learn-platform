import { TrainingsService } from './trainings.service';
import { BankService } from './bank.service';
import { PrismaService } from '../prisma/prisma.service';
import { ProfileResolverService } from '../common/profile-resolver.service';

const profiles = {
  getStudentProfileId: async () => 's1',
  getTeacherProfileId: async () => 't1',
  assertPairActive: async () => undefined,
  assertLinkParticipant: async () => ({ id: 'l1', studentId: 's1' }),
} as unknown as ProfileResolverService;

const task = {
  id: 'task1',
  examCode: 'EGE_MATH_PROFILE',
  number: 4,
  condition: 'Условие',
  answer: '0,5',
  answerType: 'NUMBER',
  solution: 'Решение',
};

function service(status: 'ASSIGNED' | 'SUBMITTED', extra = {}) {
  const selects: unknown[] = [];
  const prisma = {
    training: {
      findFirst: async () => ({
        id: 'tr1',
        status,
        teacherId: 't1',
        items: [
          {
            id: 'i1',
            taskId: 'task1',
            order: 0,
            number: 4,
            points: 1,
            answer: '0.5',
            isCorrect: true,
          },
        ],
      }),
    },
    bankTask: {
      findMany: async ({ select }: { select: Record<string, boolean> }) => {
        selects.push(select);
        return [
          Object.fromEntries(
            Object.entries(task).filter(([k]) => k === 'id' || select[k]),
          ),
        ];
      },
    },
    ...extra,
  } as unknown as PrismaService;
  return {
    svc: new TrainingsService(
      prisma,
      profiles,
      new BankService(prisma, profiles, {} as never, {} as never),
    ),
    selects,
  };
}

describe('тренировки', () => {
  it('до сдачи ученик не получает ни ответа, ни решения', async () => {
    const { svc } = service('ASSIGNED');
    const training = await svc.getForStudent('u1', 'tr1');
    expect(training.items[0].task).not.toHaveProperty('answer');
    expect(training.items[0].task).not.toHaveProperty('solution');
    expect(training.items[0].isCorrect).toBeNull();
  });

  it('после сдачи — ответ, решение и отметка верно/неверно', async () => {
    const { svc } = service('SUBMITTED');
    const training = await svc.getForStudent('u1', 'tr1');
    expect(training.items[0].task).toMatchObject({
      answer: '0,5',
      solution: 'Решение',
    });
    expect(training.items[0].isCorrect).toBe(true);
  });

  it('сданную тренировку нельзя пересдать', async () => {
    const { svc } = service('SUBMITTED');
    await expect(svc.submit('u1', 'tr1', { answers: [] })).rejects.toThrow(
      'уже сдана',
    );
  });

  it('ответ на чужое задание отклоняется', async () => {
    const { svc } = service('ASSIGNED');
    await expect(
      svc.saveAnswers('u1', 'tr1', {
        answers: [{ itemId: 'other', answer: '1' }],
      }),
    ).rejects.toThrow('не из этой тренировки');
  });

  it('пробник: после сдачи баллы попадают в критерии спецработы', async () => {
    const criterionUpdates: unknown[] = [];
    const workUpdates: unknown[] = [];
    const itemMarks: unknown[] = [];
    let status = 'ASSIGNED';
    const items = [
      {
        id: 'i1',
        order: 0,
        points: 1,
        answer: '0.5',
        task: { answer: '0,5', answerType: 'NUMBER' },
      },
      {
        id: 'i2',
        order: 1,
        points: 1,
        answer: '7',
        task: { answer: '13', answerType: 'NUMBER' },
      },
    ];
    const tx = {
      training: {
        updateMany: async () => ({ count: status === 'ASSIGNED' ? 1 : 0 }),
        update: async () => ({}),
      },
      trainingItem: {
        update: async () => ({}),
        updateMany: async (args: unknown) => itemMarks.push(args),
        findMany: async () => items,
      },
      workCriterion: {
        findMany: async () => [
          { id: 'c1', order: 0, maxPoints: 1 },
          { id: 'c2', order: 1, maxPoints: 1 },
        ],
        update: async (args: unknown) => criterionUpdates.push(args),
        updateMany: async (args: unknown) => criterionUpdates.push(args),
      },
      specialWork: { update: async (args: unknown) => workUpdates.push(args) },
    };
    const prisma = {
      training: {
        findFirst: async () => ({
          id: 'tr1',
          status,
          teacherId: 't1',
          specialWorkId: 'sw1',
          items: items.map((i) => ({
            ...i,
            taskId: 'task1',
            number: 4,
            isCorrect: null,
          })),
        }),
      },
      bankTask: { findMany: async () => [] },
      $transaction: async (fn: (t: typeof tx) => Promise<unknown>) => {
        const result = await fn(tx);
        status = 'SUBMITTED';
        return result;
      },
    } as unknown as PrismaService;
    const svc = new TrainingsService(
      prisma,
      profiles,
      new BankService(prisma, profiles, {} as never, {} as never),
    );
    await svc.submit('u1', 'tr1', { answers: [] });
    // решённое задание — полный балл, остальные — ноль одним запросом
    expect(criterionUpdates).toEqual([
      { where: { id: 'c1' }, data: { awardedPoints: 1 } },
      {
        where: { specialWorkId: 'sw1', id: { notIn: ['c1'] } },
        data: { awardedPoints: 0 },
      },
    ]);
    expect(itemMarks).toEqual([
      {
        where: { trainingId: 'tr1', id: { in: ['i1'] } },
        data: { isCorrect: true },
      },
      {
        where: { trainingId: 'tr1', id: { notIn: ['i1'] } },
        data: { isCorrect: false },
      },
    ]);
    expect(workUpdates[0]).toMatchObject({
      where: { id: 'sw1' },
      data: { score: 1, maxScore: 2, status: 'CHECKED' },
    });
  });
});
