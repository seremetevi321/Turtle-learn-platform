import {
  Harness,
  admin,
  auth,
  createHarness,
  hoursFromNow,
  link,
  student,
  teacher,
} from './harness';

/** Расписание и деньги: занятие → проведено → начисления у всех сторон */
describe('Занятия и финансы', () => {
  let h: Harness;
  let boss: Awaited<ReturnType<typeof admin>>;
  let t: Awaited<ReturnType<typeof teacher>>;
  let s: Awaited<ReturnType<typeof student>>;
  let linkId: string;
  let teacherId: string;
  let studentId: string;

  const lesson = (startHours: number, minutes = 60) =>
    h
      .http()
      .post('/teacher/lessons')
      .set(auth(t))
      .send({
        linkId,
        startAt: hoursFromNow(startHours),
        endAt: hoursFromNow(startHours + minutes / 60),
      });

  beforeAll(async () => {
    h = await createHarness();
    boss = await admin(h);
    t = await teacher(h);
    s = await student(h);
    linkId = await link(h, t, s);
    teacherId = (
      await h.prisma.teacherProfile.findUniqueOrThrow({
        where: { userId: t.userId },
      })
    ).id;
    studentId = (
      await h.prisma.studentProfile.findUniqueOrThrow({
        where: { userId: s.userId },
      })
    ).id;
  });
  afterAll(() => h?.close());

  it('занятие короче 15 минут или пересекающееся — отклоняется', async () => {
    await lesson(30, 10).expect(400);
    await lesson(30).expect(201);
    const clash = await lesson(30.5).expect(409);
    expect(clash.body.message).toMatch(/уже занятие/);
  });

  it('два одновременных занятия на одно время: проходит только одно', async () => {
    const results = await Promise.all([lesson(60), lesson(60), lesson(60)]);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(2);
  });

  it('будущее занятие нельзя отметить проведённым', async () => {
    const future = await lesson(90).expect(201);
    await h
      .http()
      .patch(`/teacher/lessons/${future.body.id}/complete`)
      .set(auth(t))
      .expect(400);
  });

  it('проведённое занятие фиксирует цены; смена цены его не меняет', async () => {
    await h
      .http()
      .patch(`/admin/links/${linkId}/pricing`)
      .set(auth(boss))
      .send({
        pricePerLesson: 2000,
        teacherPayType: 'PERCENT',
        teacherPayValue: 60,
      })
      .expect(200);

    const past = await lesson(-3).expect(201);
    const done = await h
      .http()
      .patch(`/teacher/lessons/${past.body.id}/complete`)
      .set(auth(t))
      .expect(200);
    expect(done.body.completed).toBe(true);

    // повторная отметка ничего не меняет
    const again = await h
      .http()
      .patch(`/teacher/lessons/${past.body.id}/complete`)
      .set(auth(t))
      .expect(200);
    expect(again.body.completed).toBe(false);

    await h
      .http()
      .patch(`/admin/links/${linkId}/pricing`)
      .set(auth(boss))
      .send({
        pricePerLesson: 3000,
        teacherPayType: 'FIXED',
        teacherPayValue: 1000,
      })
      .expect(200);

    const row = await h.prisma.lesson.findUniqueOrThrow({
      where: { id: past.body.id },
    });
    expect(row.chargeAmount).toBe(2000);
    expect(row.teacherPayAmount).toBe(1200);
  });

  it('отменить проведённое нельзя — деньги прошлого не пропадают', async () => {
    const past = await lesson(-6).expect(201);
    await h
      .http()
      .patch(`/teacher/lessons/${past.body.id}/complete`)
      .set(auth(t))
      .expect(200);
    const cancel = await h
      .http()
      .patch(`/teacher/lessons/${past.body.id}/cancel`)
      .set(auth(t))
      .expect(200);
    expect(cancel.body.cancelled).toBe(false);
  });

  it('сводка руководителя сходится: начислено, оплачено, долги', async () => {
    await h
      .http()
      .post('/admin/payments')
      .set(auth(boss))
      .send({ studentId, amount: 4000 })
      .expect(201);
    await h
      .http()
      .post('/admin/payouts')
      .set(auth(boss))
      .send({ teacherId, amount: 1500 })
      .expect(201);

    const ledger = await h
      .http()
      .get('/admin/finance')
      .set(auth(boss))
      .expect(200);
    const tRow = ledger.body.teachers.find(
      (r: { teacherId: string }) => r.teacherId === teacherId,
    );
    const sRow = ledger.body.students.find(
      (r: { studentId: string }) => r.studentId === studentId,
    );
    // Занятие 1: 2000 / 1200 (снимок). Занятие 2 проведено по новым ценам:
    // 3000 / 1000. Итого ученик должен 5000, заплатил 4000.
    expect(tRow).toMatchObject({ lessons: 2, accrued: 2200, owed: 700 });
    expect(sRow).toMatchObject({ lessons: 2, charged: 5000, balance: -1000 });
    expect(ledger.body.totals.margin).toBe(5000 - 2200);

    // преподаватель видит свою долю, но не цену для ученика
    const report = await h
      .http()
      .get('/teacher/finance')
      .set(auth(t))
      .expect(200);
    expect(report.body.summary.earned).toBe(2200);
    expect(JSON.stringify(report.body)).not.toMatch(
      /chargeAmount|pricePerLesson/,
    );
  });

  it('постоянное расписание раскладывается без пересечений и удаляется вместе с будущими уроками', async () => {
    const created = await h
      .http()
      .post(`/teacher/students/${linkId}/slots`)
      .set(auth(t))
      .send({ weekday: 3, startMinutes: 17 * 60, durationMinutes: 60 })
      .expect(201);
    expect(created.body.lessonsCreated).toBeGreaterThanOrEqual(7);

    // повторная раскладка не плодит дублей
    const again = await h
      .http()
      .post(`/teacher/students/${linkId}/slots/regenerate`)
      .set(auth(t))
      .expect(201);
    expect(again.body.lessonsCreated).toBe(0);

    const removed = await h
      .http()
      .delete(`/teacher/students/${linkId}/slots/${created.body.slot.id}`)
      .set(auth(t))
      .expect(200);
    expect(removed.body.lessonsRemoved).toBe(created.body.lessonsCreated);
  });
});
