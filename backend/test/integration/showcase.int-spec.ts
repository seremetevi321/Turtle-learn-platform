import { Harness, admin, auth, createHarness, teacher } from './harness';

describe('Витрина преподавателей на главной', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(() => h?.close());

  const card = (fullName: string, extra: object = {}) => ({
    fullName,
    subjects: ['Математика', 'Физика'],
    headline: 'ЕГЭ и ОГЭ',
    description: 'Готовит к экзаменам с 2020 года, объясняет на пальцах.',
    ...extra,
  });

  it('руководитель ведёт карточки, посетитель видит опубликованные по порядку', async () => {
    const boss = await admin(h);
    const t = await teacher(h);

    // обычный преподаватель витрину не трогает
    await h
      .http()
      .post('/admin/showcase')
      .set(auth(t))
      .send(card('Чужой'))
      .expect(403);

    const photo = await h
      .http()
      .post('/uploads')
      .set(auth(boss))
      .attach('file', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]), 'me.jpg')
      .expect(201);
    const photoPath = photo.body.url.split('?')[0];

    const a = await h
      .http()
      .post('/admin/showcase')
      .set(auth(boss))
      .send(card('Анна Ким', { photoUrl: photoPath }))
      .expect(201);
    const b = await h
      .http()
      .post('/admin/showcase')
      .set(auth(boss))
      .send(card('Борис Ли'))
      .expect(201);
    await h
      .http()
      .post('/admin/showcase')
      .set(auth(boss))
      .send(card('Скрытый', { isPublished: false }))
      .expect(201);

    // фото — только картинка, загруженная на платформу
    await h
      .http()
      .post('/admin/showcase')
      .set(auth(boss))
      .send(card('С чужим фото', { photoUrl: 'https://evil.example/x.jpg' }))
      .expect(400);

    let list = await h.http().get('/public/showcase').expect(200);
    expect(list.body.map((c: { fullName: string }) => c.fullName)).toEqual([
      'Анна Ким',
      'Борис Ли',
    ]);
    // посетитель получает только нужные поля, фото — подписанной ссылкой
    expect(Object.keys(list.body[0]).sort()).toEqual(
      [
        'description',
        'fullName',
        'headline',
        'id',
        'photoUrl',
        'subjects',
      ].sort(),
    );
    expect(list.body[0].photoUrl).toMatch(/^\/uploads\/.+\?exp=\d+&sig=/);

    const all = await h
      .http()
      .get('/admin/showcase')
      .set(auth(boss))
      .expect(200);
    const ids = all.body.map((c: { id: string }) => c.id);
    await h
      .http()
      .put('/admin/showcase/order')
      .set(auth(boss))
      .send({ ids: [ids[1], ids[0], ids[2]] })
      .expect(200);
    // неполный список при перестановке не принимается
    await h
      .http()
      .put('/admin/showcase/order')
      .set(auth(boss))
      .send({ ids: [ids[0]] })
      .expect(400);

    await h
      .http()
      .patch(`/admin/showcase/${a.body.id}`)
      .set(auth(boss))
      .send(card('Анна Ким-Петрова', { photoUrl: photoPath }))
      .expect(200);
    await h
      .http()
      .delete(`/admin/showcase/${b.body.id}`)
      .set(auth(boss))
      .expect(200);

    list = await h.http().get('/public/showcase').expect(200);
    expect(list.body.map((c: { fullName: string }) => c.fullName)).toEqual([
      'Анна Ким-Петрова',
    ]);
  });
});
