import {
  Harness,
  admin,
  auth,
  createHarness,
  link,
  student,
  teacher,
} from './harness';

/** Работы ученика: ДЗ, спецработы с критериями, тренировки и пробники */
describe('Домашки, спецработы, банк и пробники', () => {
  let h: Harness;
  let t: Awaited<ReturnType<typeof teacher>>;
  let s: Awaited<ReturnType<typeof student>>;
  let linkId: string;

  beforeAll(async () => {
    h = await createHarness();
    t = await teacher(h);
    s = await student(h);
    linkId = await link(h, t, s);
  });
  afterAll(() => h?.close());

  it('ДЗ: выдать → сдать → проверить; пересдать проверенное нельзя', async () => {
    const hw = await h
      .http()
      .post('/teacher/homework')
      .set(auth(t))
      .send({ linkId, title: 'Логарифмы', topics: ['логарифмы'] })
      .expect(201);
    await h
      .http()
      .patch(`/student/homework/${hw.body.id}/submit`)
      .set(auth(s))
      .send({ submissionText: '' })
      .expect(400);
    await h
      .http()
      .patch(`/student/homework/${hw.body.id}/submit`)
      .set(auth(s))
      .send({ submissionText: 'x = 8' })
      .expect(200);
    const graded = await h
      .http()
      .patch(`/teacher/homework/${hw.body.id}/grade`)
      .set(auth(t))
      .send({ grade: '5', feedback: 'Отлично' })
      .expect(200);
    expect(graded.body.status).toBe('CHECKED');
    await h
      .http()
      .patch(`/student/homework/${hw.body.id}/submit`)
      .set(auth(s))
      .send({ submissionText: 'передумал' })
      .expect(403);
  });

  it('спецработа по критериям: балл — сумма, каждый критерий обязателен', async () => {
    const work = await h
      .http()
      .post('/teacher/special-work')
      .set(auth(t))
      .send({
        linkId,
        type: 'MOCK_EXAM',
        scale: 'POINTS_100',
        title: 'Вторая часть',
        criteria: [
          { title: 'К1', maxPoints: 2 },
          { title: 'К2', maxPoints: 3 },
        ],
      })
      .expect(201);
    expect(work.body.maxScore).toBe(5);
    await h
      .http()
      .patch(`/student/special-work/${work.body.id}/submit`)
      .set(auth(s))
      .send({ submissionText: 'решение' })
      .expect(200);
    const [k1, k2] = work.body.criteria;
    await h
      .http()
      .patch(`/teacher/special-work/${work.body.id}/grade`)
      .set(auth(t))
      .send({ criteria: [{ id: k1.id, awardedPoints: 2 }] })
      .expect(400);
    await h
      .http()
      .patch(`/teacher/special-work/${work.body.id}/grade`)
      .set(auth(t))
      .send({
        criteria: [
          { id: k1.id, awardedPoints: 2 },
          { id: k2.id, awardedPoints: 4 },
        ],
      })
      .expect(400);
    const graded = await h
      .http()
      .patch(`/teacher/special-work/${work.body.id}/grade`)
      .set(auth(t))
      .send({
        criteria: [
          { id: k1.id, awardedPoints: 2 },
          { id: k2.id, awardedPoints: 1 },
        ],
      })
      .expect(200);
    expect(graded.body).toMatchObject({ score: 3, status: 'CHECKED' });
  });

  async function bankTask(number: number, answer: string) {
    const res = await h
      .http()
      .post('/teacher/bank')
      .set(auth(t))
      .send({
        examCode: 'EGE_MATH_PROFILE',
        number,
        condition: `Задача №${number}: найдите x`,
        answer,
        answerType: 'NUMBER',
        target: 'own',
      })
      .expect(201);
    return res.body.id as string;
  }

  it('тренировка: ответы скрыты до сдачи, проверка автоматическая', async () => {
    const ids = [await bankTask(1, '0,5'), await bankTask(2, '12')];
    const training = await h
      .http()
      .post('/teacher/trainings')
      .set(auth(t))
      .send({
        linkId,
        title: 'Разминка',
        examCode: 'EGE_MATH_PROFILE',
        taskIds: ids,
      })
      .expect(201);

    const before = await h
      .http()
      .get(`/student/trainings/${training.body.id}`)
      .set(auth(s))
      .expect(200);
    expect(JSON.stringify(before.body.items)).not.toMatch(
      /"answer":"(0,5|12)"/,
    );
    expect(before.body.items[0].task.solution).toBeUndefined();

    const [first, second] = before.body.items;
    const submitted = await h
      .http()
      .post(`/student/trainings/${training.body.id}/submit`)
      .set(auth(s))
      .send({
        answers: [
          { itemId: first.id, answer: '.5' },
          { itemId: second.id, answer: '13' },
        ],
      })
      .expect(201);
    expect(submitted.body.score).toBe(1);
    expect(
      submitted.body.items.map((i: { isCorrect: boolean }) => i.isCorrect),
    ).toEqual([true, false]);
    // повторная сдача не пересчитывает
    await h
      .http()
      .post(`/student/trainings/${training.body.id}/submit`)
      .set(auth(s))
      .send({ answers: [] })
      .expect(403);
  });

  it('пробник из банка: решение на платформе переносится в критерии', async () => {
    const ids = [
      await bankTask(3, '7'),
      await bankTask(4, '0,25'),
      await bankTask(5, '3'),
    ];
    await h
      .http()
      .post('/teacher/mock-exams')
      .set(auth(t))
      .send({
        linkIds: [linkId],
        title: 'Пробник октябрь',
        examCode: 'EGE_MATH_PROFILE',
        taskIds: ids,
      })
      .expect(201);
    const works = await h
      .http()
      .get('/student/special-work')
      .set(auth(s))
      .expect(200);
    const mock = works.body.find(
      (w: { title: string }) => w.title === 'Пробник октябрь',
    );
    expect(mock.training).toBeTruthy();
    // сдать файлом нельзя — только на платформе
    await h
      .http()
      .patch(`/student/special-work/${mock.id}/submit`)
      .set(auth(s))
      .send({ submissionText: 'фото' })
      .expect(400);

    const training = await h
      .http()
      .get(`/student/trainings/${mock.training.id}`)
      .set(auth(s))
      .expect(200);
    await h
      .http()
      .post(`/student/trainings/${mock.training.id}/submit`)
      .set(auth(s))
      .send({
        answers: training.body.items.map(
          (i: { id: string; order: number }) => ({
            itemId: i.id,
            answer: ['7', '0.25', '4'][i.order],
          }),
        ),
      })
      .expect(201);

    const history = await h
      .http()
      .get('/student/special-work/mock-exam-history')
      .set(auth(s))
      .expect(200);
    const result = history.body.find((w: { id: string }) => w.id === mock.id);
    expect(result).toMatchObject({ score: 2, maxScore: 3 });
    expect(
      result.criteria.map((c: { awardedPoints: number }) => c.awardedPoints),
    ).toEqual([1, 1, 0]);
  });

  it('базовый банк пополняет только руководитель', async () => {
    const payload = {
      examCode: 'EGE_MATH_PROFILE',
      number: 6,
      condition: 'Вероятность',
      answer: '0,2',
      answerType: 'NUMBER',
      target: 'base',
    };
    await h.http().post('/teacher/bank').set(auth(t)).send(payload).expect(403);
    const boss = await admin(h);
    await h
      .http()
      .post('/teacher/bank')
      .set(auth(boss))
      .send(payload)
      .expect(201);
  });
});
