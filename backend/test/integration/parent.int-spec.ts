import { AutoCloseService } from '../../src/schedule/auto-close.service';
import {
  auth,
  createHarness,
  hoursFromNow,
  link,
  teacher,
  student,
} from './harness';

it('Урок закрывается один раз, разовый перенос и отмена корректируют расчёт семьи', async () => {
  const h = await createHarness();
  try {
    const t = await teacher(h),
      s = await student(h),
      other = await student(h);
    const linkId = await link(h, t, s);
    const { teacherId, studentId } = await h.prisma.teacherStudentLink.update({
      where: { id: linkId },
      data: {
        pricePerLesson: 1800,
        teacherPayType: 'PERCENT',
        teacherPayValue: 60,
      },
    });
    const create = (hour: number, autoClose = true) =>
      h.prisma.lesson.create({
        data: {
          teacherId,
          linkId,
          startAt: hoursFromNow(hour),
          endAt: hoursFromNow(hour + 1),
          autoClose,
        },
      });
    const past = await create(-8),
      recent = await create(-4),
      ongoing = await create(-0.5),
      old = await create(-24, false);
    const service = h.app.get(AutoCloseService);
    const counts = await Promise.all([service.closeDue(), service.closeDue()]);
    expect(counts[0] + counts[1]).toBe(2);
    expect(
      await h.prisma.lesson.findUnique({ where: { id: past.id } }),
    ).toMatchObject({
      status: 'COMPLETED',
      autoCompletedAt: expect.any(Date),
      chargeAmount: 1800,
      teacherPayAmount: 1080,
    });
    expect(
      await h.prisma.lesson.count({
        where: { id: { in: [ongoing.id, old.id] }, status: 'SCHEDULED' },
      }),
    ).toBe(2);
    await h
      .http()
      .patch('/teacher/lessons/' + ongoing.id + '/complete')
      .set(auth(t))
      .expect(400);
    await h.prisma.studentPayment.create({
      data: {
        studentId,
        amount: 2100,
        paidAt: new Date(),
        note: 'private-note',
      },
    });
    await h.prisma.homework.create({
      data: {
        teacherId,
        studentId,
        title: 'Алгебра',
        dueAt: hoursFromNow(-2),
        description: 'private-description',
      },
    });
    const path = '/student/parent-report';
    const report = () => h.http().get(path).set(auth(s)).expect(200);
    await h.http().get(path).expect(401);
    await h.http().get(path).set(auth(t)).expect(403);
    const empty = await h
      .http()
      .get(path + '?studentId=' + studentId)
      .set(auth(other))
      .expect(200);
    expect(empty.body.lessons).toHaveLength(0);
    expect(empty.body.payments).toHaveLength(0);
    const response = await report();
    expect(response.headers['cache-control']).toContain('no-store');
    expect(response.text).not.toMatch(
      /teacherPay|paymentNote|private-note|private-description|pricePerLesson|chargeAmount/,
    );
    expect(response.body.totals).toEqual({
      charged: 3600,
      received: 2100,
      balance: -1500,
    });
    expect(response.body.lessons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: past.id, covered: 1800 }),
        expect.objectContaining({ id: recent.id, covered: 300 }),
      ]),
    );
    const future = hoursFromNow(48);
    await h
      .http()
      .patch('/teacher/lessons/' + past.id + '/move')
      .set(auth(t))
      .send({ startAt: future, previousStart: past.startAt })
      .expect(200);
    await h
      .http()
      .patch('/teacher/lessons/' + past.id + '/cancel')
      .set(auth(t))
      .send({ previousStart: past.startAt })
      .expect(409);
    expect(
      await h.prisma.lesson.findUnique({ where: { id: past.id } }),
    ).toMatchObject({
      status: 'SCHEDULED',
      chargeAmount: null,
      teacherPayAmount: null,
      autoCompletedAt: null,
      slotOccurrence: past.startAt,
    });
    const list = await h
      .http()
      .get('/student/lessons')
      .set(auth(s))
      .expect(200);
    expect(list.body).toContainEqual(
      expect.objectContaining({
        id: past.id,
        startAt: future,
        status: 'SCHEDULED',
      }),
    );
    expect((await report()).body.totals.balance).toBe(300);
    await h
      .http()
      .patch('/teacher/lessons/' + recent.id + '/cancel')
      .set(auth(t))
      .send({ previousStart: recent.startAt })
      .expect(200);
    expect((await report()).body.totals.balance).toBe(2100);
    expect(await service.closeDue()).toBe(0);
  } finally {
    await h.close();
  }
});
