import { MathCatalog } from '../../src/bank/math/catalog';
import {
  auth,
  createHarness,
  hoursFromNow,
  link,
  student,
  teacher,
} from './harness';

it('Перенос урока сохраняет длительность, учитывает права, конфликты и версию расписания', async () => {
  const h = await createHarness();
  try {
    const t = await teacher(h),
      other = await teacher(h),
      s = await student(h),
      linkId = await link(h, t, s);
    const startAt = hoursFromNow(48),
      endAt = hoursFromNow(49);
    const lesson = await h
      .http()
      .post('/teacher/lessons')
      .set(auth(t))
      .send({ linkId, startAt, endAt })
      .expect(201);
    const path = '/teacher/lessons/' + String(lesson.body.id) + '/move';
    const data = { previousStart: startAt, startAt: hoursFromNow(60) };
    await h.http().patch(path).set(auth(other)).send(data).expect(404);
    await h.http().patch(path).set(auth(s)).send(data).expect(403);
    await h
      .http()
      .post('/teacher/lessons')
      .set(auth(t))
      .send({ linkId, startAt: hoursFromNow(55), endAt: hoursFromNow(56) })
      .expect(201);
    await h
      .http()
      .patch(path)
      .set(auth(t))
      .send({ ...data, startAt: hoursFromNow(55.5) })
      .expect(409);
    const moved = await h
      .http()
      .patch(path)
      .set(auth(t))
      .send(data)
      .expect(200);
    expect(
      Date.parse(String(moved.body.endAt)) - Date.parse(data.startAt),
    ).toBe(Date.parse(endAt) - Date.parse(startAt));
    await h.http().patch(path).set(auth(t)).send(data).expect(409);
  } finally {
    await h.close();
  }
});
it('Поиск материалов доступен только участникам пары и не возвращает ссылку на файл', async () => {
  const h = await createHarness();
  try {
    const t = await teacher(h),
      s = await student(h),
      other = await student(h),
      linkId = await link(h, t, s);
    const file = await h.prisma.fileLibraryItem.create({
      data: {
        title: 'Algebra',
        folder: 'Tests',
        linkId,
        uploadedBy: 'TEACHER',
        fileUrl: 'example.pdf',
      },
    });
    for (const p of [s, t]) {
      const res = await h
        .http()
        .get('/files/search?q=algebra')
        .set(auth(p))
        .expect(200);
      expect(res.body).toEqual([
        { title: file.title, folder: file.folder, id: file.id, linkId },
      ]);
    }
    await h
      .http()
      .get('/files/search?q=algebra')
      .set(auth(other))
      .expect(200, []);
    await h.http().get('/files/search?q=al%25').set(auth(s)).expect(200, []);
  } finally {
    await h.close();
  }
});

it('Продление расписания не дублирует перенесённый урок регулярной серии', async () => {
  const h = await createHarness();
  try {
    const t = await teacher(h),
      s = await student(h),
      linkId = await link(h, t, s);
    const base = '/teacher/students/' + linkId + '/slots';
    await h
      .http()
      .post(base)
      .set(auth(t))
      .send({ weekday: 2, startMinutes: 840, durationMinutes: 60 })
      .expect(201);
    const lessons = await h.prisma.lesson.findMany({
      where: { linkId },
      orderBy: { startAt: 'asc' },
    });
    await h
      .http()
      .patch('/teacher/lessons/' + lessons[0].id + '/cancel')
      .set(auth(t))
      .send({ previousStart: lessons[0].startAt })
      .expect(200);
    const occurrence = lessons[1];
    expect(occurrence).toBeDefined();
    let previousStart = occurrence.startAt;
    for (const n of [1, 2]) {
      const startAt = new Date(+occurrence.startAt + n * 86400000);
      await h
        .http()
        .patch('/teacher/lessons/' + occurrence.id + '/move')
        .set(auth(t))
        .send({ previousStart, startAt })
        .expect(200);
      previousStart = startAt;
    }
    await h
      .http()
      .post(base + '/regenerate')
      .set(auth(t))
      .expect(201);
    expect(await h.prisma.lesson.count({ where: { linkId } })).toBe(
      lessons.length,
    );
    expect(
      await h.prisma.lesson.count({
        where: { linkId, startAt: occurrence.startAt },
      }),
    ).toBe(0);
  } finally {
    await h.close();
  }
});

it('Уровень встроенного банка применим к целому варианту ОГЭ без повторов', async () => {
  const h = await createHarness();
  try {
    const t = await teacher(h);
    await h.app.get(MathCatalog).onApplicationBootstrap();
    const input = {
      examCode: 'OGE_MATH',
      scope: 'builtin',
      level: 'advanced',
      plan: Array.from({ length: 19 }, (_, i) => ({ number: i + 1, count: 1 })),
    };
    const exclude: string[] = [];
    for (let i = 0; i < 3; i++) {
      const response = await h
        .http()
        .post('/teacher/trainings/pick')
        .set(auth(t))
        .send({ ...input, exclude })
        .expect(201);
      const tasks = (
        response.body as { tasks: { id: string; condition: string }[] }
      ).tasks;
      expect(tasks.length).toBe(19);
      expect(
        new Set(tasks.slice(0, 5).map((x) => x.condition.split('\n')[0])).size,
      ).toBe(1);
      exclude.push(...tasks.map((task) => task.id));
    }
    expect(new Set(exclude).size).toBe(57);
    await h
      .http()
      .post('/teacher/trainings/pick')
      .set(auth(t))
      .send({ ...input, scope: 'own' })
      .expect(400);
  } finally {
    await h.close();
  }
});
