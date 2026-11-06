import {
  Harness,
  admin,
  auth,
  createHarness,
  link,
  register,
  student,
  teacher,
} from './harness';

describe('Вход, сессии и пароли', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(() => h?.close());

  it('регистрация → вход → /auth/me', async () => {
    const s = await student(h);
    const login = await h
      .http()
      .post('/auth/login')
      .send({ email: s.email.toUpperCase(), password: s.password })
      .expect(200);
    const me = await h
      .http()
      .get('/auth/me')
      .set({ Authorization: `Bearer ${login.body.accessToken}` })
      .expect(200);
    expect(me.body).toMatchObject({ role: 'STUDENT', isAdmin: false });
  });

  it('повторная регистрация на ту же почту — 409', async () => {
    const s = await student(h);
    await h
      .http()
      .post('/auth/register')
      .send({
        email: s.email,
        password: 'another-123',
        fullName: 'Двойник',
        role: 'STUDENT',
        consent: true,
      })
      .expect(409);
  });

  it('refresh-токен одноразовый: повтор вне окна закрывает сессию', async () => {
    const s = await student(h);
    const first = await h
      .http()
      .post('/auth/refresh')
      .send({ refreshToken: s.refreshToken })
      .expect(200);
    // Окно терпимости для параллельных вкладок — одна дополнительная выдача
    await h
      .http()
      .post('/auth/refresh')
      .send({ refreshToken: s.refreshToken })
      .expect(200);
    // Вторая повторная выдача — уже кража: сессия закрывается целиком
    await h
      .http()
      .post('/auth/refresh')
      .send({ refreshToken: s.refreshToken })
      .expect(401);
    await h
      .http()
      .post('/auth/refresh')
      .send({ refreshToken: first.body.refreshToken })
      .expect(401);
  });

  it('смена пароля: старый не подходит, другие устройства выходят', async () => {
    const s = await student(h);
    await h
      .http()
      .post('/auth/change-password')
      .set(auth(s))
      .send({ currentPassword: 'wrong-pass', newPassword: 'new-pass-123' })
      .expect(400);
    const changed = await h
      .http()
      .post('/auth/change-password')
      .set(auth(s))
      .send({ currentPassword: s.password, newPassword: 'new-pass-123' })
      .expect(200);
    expect(changed.body.accessToken).toBeTruthy();
    // старая сессия больше не обновляется
    await h
      .http()
      .post('/auth/refresh')
      .send({ refreshToken: s.refreshToken })
      .expect(401);
    await h
      .http()
      .post('/auth/login')
      .send({ email: s.email, password: s.password })
      .expect(401);
    await h
      .http()
      .post('/auth/login')
      .send({ email: s.email, password: 'new-pass-123' })
      .expect(200);
  });

  it('новый преподаватель ждёт подтверждения: рабочие разделы закрыты', async () => {
    const t = await register(h, 'TEACHER');
    await h.http().get('/teacher/students').set(auth(t)).expect(403);
    // профиль заполнить можно
    await h.http().get('/teacher/profile').set(auth(t)).expect(200);
  });

  it('руководитель подтверждает и увольняет; уволенный не входит', async () => {
    const boss = await admin(h);
    const t = await register(h, 'TEACHER');
    const profile = await h.prisma.teacherProfile.findUniqueOrThrow({
      where: { userId: t.userId },
    });
    await h
      .http()
      .post(`/admin/teachers/${profile.id}/approve`)
      .set(auth(boss))
      .expect(201);
    await h.http().get('/teacher/students').set(auth(t)).expect(200);

    const s = await student(h);
    await link(h, t, s);
    const spare = await h
      .http()
      .post('/teacher/invites')
      .set(auth(t))
      .expect(201);

    await h
      .http()
      .post(`/admin/teachers/${profile.id}/dismiss`)
      .set(auth(boss))
      .expect(201);
    await h.http().get('/teacher/students').set(auth(t)).expect(403);
    await h
      .http()
      .post('/auth/login')
      .send({ email: t.email, password: t.password })
      .expect(403);
    // пары ушли в архив, неиспользованный код больше не работает
    const links = await h.prisma.teacherStudentLink.findMany({
      where: { teacherId: profile.id },
    });
    expect(links.every((l) => l.status === 'ARCHIVED')).toBe(true);
    const other = await student(h);
    await h
      .http()
      .post('/student/invites/redeem')
      .set(auth(other))
      .send({ code: spare.body.code })
      .expect(404);
  });

  it('код неподтверждённого преподавателя не срабатывает', async () => {
    const t = await teacher(h);
    const invite = await h
      .http()
      .post('/teacher/invites')
      .set(auth(t))
      .expect(201);
    await h.prisma.teacherProfile.update({
      where: { userId: t.userId },
      data: { status: 'PENDING' },
    });
    h.forget(t.userId);
    const s = await student(h);
    await h
      .http()
      .post('/student/invites/redeem')
      .set(auth(s))
      .send({ code: invite.body.code })
      .expect(409);
  });

  it('руководитель сбрасывает пароль: временный работает, старые сессии — нет', async () => {
    const boss = await admin(h);
    const s = await student(h);
    const profile = await h.prisma.studentProfile.findUniqueOrThrow({
      where: { userId: s.userId },
    });
    // не руководителю — нельзя
    await h
      .http()
      .post(`/admin/students/${profile.id}/reset-password`)
      .set(auth(s))
      .expect(403);
    const res = await h
      .http()
      .post(`/admin/students/${profile.id}/reset-password`)
      .set(auth(boss))
      .expect(201);
    expect(res.body.temporaryPassword).toHaveLength(12);
    await h
      .http()
      .post('/auth/refresh')
      .send({ refreshToken: s.refreshToken })
      .expect(401);
    await h
      .http()
      .post('/auth/login')
      .send({ email: s.email, password: res.body.temporaryPassword })
      .expect(200);
  });
});
