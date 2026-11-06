import { Harness, SentMail, auth, createHarness, student } from './harness';

const tokenFrom = (mail: SentMail) =>
  new URL(mail.action!.url).searchParams.get('token')!;

describe('Почта: подтверждение и восстановление пароля', () => {
  let h: Harness;
  const mailbox: SentMail[] = [];
  beforeAll(async () => {
    h = await createHarness({ mailbox });
  });
  afterAll(() => h?.close());
  const wait = () => new Promise((r) => setTimeout(r, 300));

  it('регистрация без согласия на обработку данных не проходит', async () => {
    await h
      .http()
      .post('/auth/register')
      .send({
        email: 'no-consent@test.ru',
        password: 'password-123',
        fullName: 'Без согласия',
        role: 'STUDENT',
      })
      .expect(400);
  });

  it('после регистрации приходит письмо, ссылка подтверждает почту один раз', async () => {
    mailbox.length = 0;
    const s = await student(h);
    await wait();
    const letter = mailbox.find((m) => m.to === s.email);
    expect(letter?.subject).toBe('Подтвердите почту');
    expect(letter?.action?.url).toMatch(
      /^http:\/\/localhost:3000\/verify-email\?token=/,
    );

    let me = await h.http().get('/auth/me').set(auth(s)).expect(200);
    expect(me.body.emailVerified).toBe(false);
    const consent = await h.prisma.user.findUniqueOrThrow({
      where: { id: s.userId },
    });
    expect(consent.consentAt).toBeInstanceOf(Date);

    await h
      .http()
      .post('/auth/verify-email')
      .send({ token: tokenFrom(letter!) })
      .expect(200);
    me = await h.http().get('/auth/me').set(auth(s)).expect(200);
    expect(me.body.emailVerified).toBe(true);
    // повторно та же ссылка не срабатывает
    await h
      .http()
      .post('/auth/verify-email')
      .send({ token: tokenFrom(letter!) })
      .expect(400);
  });

  it('сброс пароля: одинаковый ответ для любых адресов, ссылка одноразовая', async () => {
    const s = await student(h);
    await wait();
    mailbox.length = 0;

    await h
      .http()
      .post('/auth/forgot-password')
      .send({ email: 'nobody@test.ru' })
      .expect(200, { ok: true });
    await h
      .http()
      .post('/auth/forgot-password')
      .send({ email: s.email.toUpperCase() })
      .expect(200, { ok: true });
    await wait();
    expect(mailbox).toHaveLength(1);
    const token = tokenFrom(mailbox[0]);

    const reset = await h
      .http()
      .post('/auth/reset-password')
      .send({ token, newPassword: 'brand-new-pass' })
      .expect(200);
    expect(reset.body.accessToken).toBeTruthy();
    expect(reset.body.user.emailVerified).toBe(true);

    // старая сессия закрыта, старый пароль не подходит, новый — да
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
      .send({ email: s.email, password: 'brand-new-pass' })
      .expect(200);
    // ссылка одноразовая
    await h
      .http()
      .post('/auth/reset-password')
      .send({ token, newPassword: 'another-pass-1' })
      .expect(400);
  });

  it('просроченная ссылка не работает, письма не чаще раза в минуту', async () => {
    const s = await student(h);
    await wait();
    mailbox.length = 0;
    await h
      .http()
      .post('/auth/forgot-password')
      .send({ email: s.email })
      .expect(200);
    await h
      .http()
      .post('/auth/forgot-password')
      .send({ email: s.email })
      .expect(200);
    await wait();
    expect(mailbox).toHaveLength(1);

    await h.prisma.emailToken.updateMany({
      where: { userId: s.userId, purpose: 'RESET_PASSWORD' },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await h
      .http()
      .post('/auth/reset-password')
      .send({ token: tokenFrom(mailbox[0]), newPassword: 'whatever-123' })
      .expect(400);

    await h.http().post('/auth/resend-verification').set(auth(s)).expect(400); // письмо подтверждения ушло при регистрации меньше минуты назад
  });

  it('сервер сообщает, что восстановление по почте доступно', async () => {
    await h.http().get('/auth/config').expect(200, { emailEnabled: true });
  });
});
