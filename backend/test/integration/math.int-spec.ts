import {
  Harness,
  auth,
  createHarness,
  link,
  student,
  teacher,
} from './harness';
import { MathCatalog } from '../../src/bank/math/catalog';
import { BankTask } from '@prisma/client';

describe('Встроенный банк и домашние работы', () => {
  let h: Harness,
    t: Awaited<ReturnType<typeof teacher>>,
    s: Awaited<ReturnType<typeof student>>,
    linkId: string;
  beforeAll(async () => {
    h = await createHarness();
    await h.app.get(MathCatalog).onApplicationBootstrap();
    t = await teacher(h);
    s = await student(h);
    linkId = await link(h, t, s);
  });
  afterAll(() => h?.close());

  it('повторная установка не перезаписывает правки и архив', async () => {
    const first = await h.prisma.bankTask.findFirstOrThrow({
      where: { examCode: 'OGE_MATH', number: 9 },
    });
    await h.prisma.bankTask.update({
      where: { id: first.id },
      data: { archivedAt: new Date(), condition: 'Сохранить правку' },
    });
    await h.app.get(MathCatalog).onApplicationBootstrap();
    expect(await h.prisma.bankTask.count()).toBe(2120);
    const task = await h.prisma.bankTask.findUniqueOrThrow({
      where: { id: first.id },
    });
    expect(task.archivedAt).not.toBeNull();
    expect(task.condition).toBe('Сохранить правку');
  });

  it.each([
    ['EGE_MATH_PROFILE', 12],
    ['EGE_MATH_BASE', 21],
    ['OGE_MATH', 19],
  ] as const)(
    'полный вариант %s и замена без повторов',
    async (examCode, count) => {
      const plan = Array.from({ length: count }, (_, i) => ({
        number: i + 1,
        count: 1,
      }));
      const pick = async (exclude: string[]) => {
        const r = await h
          .http()
          .post('/teacher/trainings/pick')
          .set(auth(t))
          .send({ linkId, examCode, plan, scope: 'builtin', exclude })
          .expect(201);
        expect(r.body.shortage).toEqual([]);
        const tasks: BankTask[] = r.body.tasks;
        expect(tasks.map((t) => t.number)).toEqual(plan.map((p) => p.number));
        if (examCode === 'OGE_MATH')
          expect(
            new Set(tasks.slice(0, 5).map((t) => t.condition.split('\n')[0]))
              .size,
          ).toBe(1);
        return tasks.map((t) => t.id);
      };
      const first = await pick([]);
      expect(new Set([...first, ...(await pick(first))]).size).toBe(2 * count);
    },
  );

  it('ДЗ хранит снимок, не дублируется и проверяется один раз', async () => {
    const examCode = 'OGE_MATH';
    const task = await h
      .http()
      .post('/teacher/bank')
      .set(auth(t))
      .send({
        examCode,
        number: 6,
        condition: 'Вычислите 1 : 2',
        answer: '0,5',
        answerType: 'NUMBER',
        solution: 'Половина единицы',
      })
      .expect(201);
    const r = await h
      .http()
      .post('/teacher/trainings')
      .set(auth(t))
      .send({
        linkId,
        examCode,
        taskIds: [task.body.id],
        title: 'Дроби',
        asHomework: true,
      })
      .expect(201);
    const { id, homeworkId } = r.body;
    expect(homeworkId).toBeTruthy();
    await h.prisma.bankTask.update({
      where: { id: task.body.id },
      data: { condition: 'Новая задача', answer: '88' },
    });
    const url = '/student/trainings/' + id;
    const get = () => h.http().get(url).set(auth(s)).expect(200);
    const studentList = await h
      .http()
      .get('/student/trainings')
      .set(auth(s))
      .expect(200);
    expect(studentList.body).toEqual([]);
    const item = (await get()).body.items[0];
    expect(item.task.condition).toBe(task.body.condition);
    expect(item.task).not.toHaveProperty('answer');
    expect(item.task).not.toHaveProperty('solution');
    expect(item).not.toHaveProperty('snapshot');
    const other = await student(h);
    await h.http().get(url).set(auth(other)).expect(404);
    await h
      .http()
      .patch('/student/homework/' + homeworkId + '/submit')
      .set(auth(s))
      .send({ submissionText: 'не бланк' })
      .expect(400);
    await h
      .http()
      .patch('/teacher/homework/' + homeworkId + '/grade')
      .set(auth(t))
      .send({ grade: '5' })
      .expect(400);
    const answer = { itemId: item.id, answer: '1/2' };
    await h
      .http()
      .patch(url + '/answers')
      .set(auth(s))
      .send({ answers: [answer, answer] })
      .expect(400);
    await h
      .http()
      .patch(url + '/answers')
      .set(auth(s))
      .send({ answers: [answer] })
      .expect(200);
    expect((await get()).body.items[0].answer).toBe('1/2');
    const submitted = await h
      .http()
      .post(url + '/submit')
      .set(auth(s))
      .send({ answers: [] })
      .expect(201);
    expect(submitted.body.score).toBe(1);
    expect(submitted.body.items[0].task.solution).toBe(task.body.solution);
    await h
      .http()
      .patch(url + '/answers')
      .set(auth(s))
      .send({ answers: [{ itemId: item.id, answer: '2' }] })
      .expect(403);
    const hw = await h.http().get('/student/homework').set(auth(s)).expect(200);
    expect(hw.body[0]).toMatchObject({
      status: 'CHECKED',
      grade: '1 из 1',
      training: { id, score: 1, maxScore: 1 },
    });
    const stats = await h
      .http()
      .get('/student/trainings/stats')
      .set(auth(s))
      .expect(200);
    expect(stats.body).toEqual([{ number: 6, examCode, correct: 1, total: 1 }]);
  });

  it('сохраняет геометрию в выданной работе и отдаёт её без ключа', async () => {
    const task = await h.prisma.bankTask.findFirstOrThrow({
      where: { prototype: 'OGE_MATH:18:grid' },
    });
    const issued = await h
      .http()
      .post('/teacher/trainings')
      .set(auth(t))
      .send({
        title: 'Сетка',
        examCode: task.examCode,
        linkId,
        taskIds: [task.id],
      })
      .expect(201);
    const result = await h
      .http()
      .get('/student/trainings/' + issued.body.id)
      .set(auth(s))
      .expect(200);
    expect(result.body.items[0].task.diagram).toEqual(task.diagram);
    expect(task.diagram).toMatchObject({ kind: 'triangle' });
    expect(result.body.items[0].task).not.toHaveProperty('answer');
  });

  it('проверяет длину нового пароля в байтах UTF-8', async () => {
    await h
      .http()
      .post('/auth/register')
      .send({
        email: 'longpass@test.ru',
        password: 'ё'.repeat(37),
        consent: true,
        role: 'STUDENT',
        fullName: 'Тест',
      })
      .expect(400);
  });
});
