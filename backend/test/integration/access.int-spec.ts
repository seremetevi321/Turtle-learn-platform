import {
  Harness,
  auth,
  createHarness,
  hoursFromNow,
  link,
  student,
  teacher,
} from './harness';

/**
 * Чужое не видно и не меняется: у каждой пары свои занятия, работы,
 * материалы и заметки. Проверяем на двух независимых парах.
 */
describe('Доступы между парами', () => {
  let h: Harness;
  let t1: Awaited<ReturnType<typeof teacher>>;
  let t2: Awaited<ReturnType<typeof teacher>>;
  let s1: Awaited<ReturnType<typeof student>>;
  let s2: Awaited<ReturnType<typeof student>>;
  let link1: string;
  let link2: string;

  beforeAll(async () => {
    h = await createHarness();
    t1 = await teacher(h, 'Анна Первая');
    t2 = await teacher(h, 'Борис Второй');
    s1 = await student(h, 'Вика');
    s2 = await student(h, 'Гоша');
    link1 = await link(h, t1, s1);
    link2 = await link(h, t2, s2);
  });
  afterAll(() => h?.close());

  it('преподаватель не ставит занятие, ДЗ и работу в чужую пару', async () => {
    await h
      .http()
      .post('/teacher/lessons')
      .set(auth(t2))
      .send({
        linkId: link1,
        startAt: hoursFromNow(24),
        endAt: hoursFromNow(25),
      })
      .expect(403);
    await h
      .http()
      .post('/teacher/homework')
      .set(auth(t2))
      .send({ linkId: link1, title: 'Чужое ДЗ' })
      .expect(403);
    await h
      .http()
      .post('/teacher/special-work')
      .set(auth(t2))
      .send({
        linkId: link1,
        type: 'TEST',
        scale: 'POINTS_5',
        title: 'Чужая контрольная',
      })
      .expect(403);
  });

  it('ученик не сдаёт чужое ДЗ, преподаватель не проверяет чужое', async () => {
    const hw = await h
      .http()
      .post('/teacher/homework')
      .set(auth(t1))
      .send({ linkId: link1, title: 'Квадратные уравнения' })
      .expect(201);
    await h
      .http()
      .patch(`/student/homework/${hw.body.id}/submit`)
      .set(auth(s2))
      .send({ submissionText: 'не моё' })
      .expect(403);
    await h
      .http()
      .patch(`/teacher/homework/${hw.body.id}/grade`)
      .set(auth(t2))
      .send({ grade: '5' })
      .expect(403);
    // список ученика не содержит чужих работ
    const list = await h
      .http()
      .get('/student/homework')
      .set(auth(s2))
      .expect(200);
    expect(list.body).toHaveLength(0);
  });

  it('материалы, заметки, статистика и доски чужой пары закрыты', async () => {
    await h.http().get(`/files/link/${link1}`).set(auth(s2)).expect(403);
    await h
      .http()
      .get(`/teacher/students/${link1}/notes`)
      .set(auth(t2))
      .expect(403);
    await h
      .http()
      .get(`/teacher/links/${link1}/stats`)
      .set(auth(t2))
      .expect(403);
    await h
      .http()
      .get('/boards')
      .query({ linkId: link1 })
      .set(auth(s2))
      .expect(403);
    const main = await h
      .http()
      .get('/boards/main')
      .query({ linkId: link1 })
      .set(auth(s1))
      .expect(200);
    await h.http().get(`/boards/${main.body.id}`).set(auth(t2)).expect(403);
  });

  it('ученик видит у преподавателя только публичные поля', async () => {
    const res = await h
      .http()
      .get('/student/teachers')
      .set(auth(s1))
      .expect(200);
    expect(res.body).toHaveLength(1);
    expect(Object.keys(res.body[0].teacher).sort()).toEqual(
      ['avatarUrl', 'bio', 'fullName', 'id', 'subjects'].sort(),
    );
  });

  it('цены центра не видны ни преподавателю, ни ученику', async () => {
    const boss = await teacher(h, 'Руководитель');
    await h.prisma.user.update({
      where: { id: boss.userId },
      data: { isAdmin: true },
    });
    h.forget(boss.userId);
    await h
      .http()
      .patch(`/admin/links/${link2}/pricing`)
      .set(auth(boss))
      .send({
        pricePerLesson: 2000,
        teacherPayType: 'PERCENT',
        teacherPayValue: 50,
      })
      .expect(200);

    const forTeacher = await h
      .http()
      .get('/teacher/students')
      .set(auth(t2))
      .expect(200);
    expect(forTeacher.body[0].pricePerLesson).toBeUndefined();
    expect(forTeacher.body[0].teacherPayPerLesson).toBe(1000);

    const forStudent = await h
      .http()
      .get('/student/teachers')
      .set(auth(s2))
      .expect(200);
    expect(JSON.stringify(forStudent.body)).not.toMatch(
      /pricePerLesson|teacherPay|ratePerLesson/,
    );
  });

  it('ученик уходит: пара в архиве, писать нельзя, история читается', async () => {
    const hw = await h
      .http()
      .post('/teacher/homework')
      .set(auth(t1))
      .send({ linkId: link1, title: 'Последнее ДЗ' })
      .expect(201);
    const future = await h
      .http()
      .post('/teacher/lessons')
      .set(auth(t1))
      .send({
        linkId: link1,
        startAt: hoursFromNow(48),
        endAt: hoursFromNow(49),
      })
      .expect(201);

    await h
      .http()
      .post(`/student/teachers/${link1}/leave`)
      .set(auth(s1))
      .expect(200);

    // будущее занятие без работ удалено
    expect(
      await h.prisma.lesson.findUnique({ where: { id: future.body.id } }),
    ).toBeNull();
    // ДЗ сдать уже нельзя, но в списке оно осталось
    await h
      .http()
      .patch(`/student/homework/${hw.body.id}/submit`)
      .set(auth(s1))
      .send({ submissionText: 'поздно' })
      .expect(403);
    const list = await h
      .http()
      .get('/student/homework')
      .set(auth(s1))
      .expect(200);
    expect(list.body.map((x: { id: string }) => x.id)).toContain(hw.body.id);
    // новое ДЗ в архивную пару не ставится
    await h
      .http()
      .post('/teacher/homework')
      .set(auth(t1))
      .send({ linkId: link1, title: 'После ухода' })
      .expect(403);
    // доски архивной пары — только чтение
    const boards = await h
      .http()
      .get('/boards')
      .query({ linkId: link1 })
      .set(auth(t1))
      .expect(200);
    const board = await h
      .http()
      .get(`/boards/${boards.body[0].id}`)
      .set(auth(t1))
      .expect(200);
    expect(board.body.readOnly).toBe(true);
  });

  it('прикрепить можно только свой файл', async () => {
    const upload = await h
      .http()
      .post('/uploads')
      .set(auth(t2))
      .attach('file', Buffer.from('%PDF-1.4 test'), 'task.pdf')
      .expect(201);
    const path = upload.body.url.split('?')[0];
    // чужой файл ученик к своей сдаче не приложит
    const hw = await h
      .http()
      .post('/teacher/homework')
      .set(auth(t2))
      .send({ linkId: link2, title: 'С файлом', attachments: [path] })
      .expect(201);
    await h
      .http()
      .patch(`/student/homework/${hw.body.id}/submit`)
      .set(auth(s2))
      .send({ submissionFiles: [path] })
      .expect(400);
    // а файл по подписанной ссылке открывается, без подписи — нет
    await h.http().get(path).expect(403);
    await h.http().get(upload.body.url).expect(200);
  });

  it('файл с чужим содержимым под видом картинки не сохраняется', async () => {
    const before = await h.prisma.upload.count();
    const res = await h
      .http()
      .post('/uploads')
      .set(auth(t2))
      .attach('file', Buffer.from('<html><script>alert(1)</script>'), 'cat.png')
      .expect(400);
    expect(res.body.message).toMatch(/PNG/);
    expect(await h.prisma.upload.count()).toBe(before);
    // текстовые форматы сигнатуры не имеют и принимаются как есть
    await h
      .http()
      .post('/uploads')
      .set(auth(t2))
      .attach('file', Buffer.from('a;b\n1;2'), 'data.csv')
      .expect(201);
  });
});
