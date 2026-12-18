import type { Socket } from 'socket.io-client';
import {
  Harness,
  auth,
  connect,
  createHarness,
  emitAck,
  link,
  nextEvent,
  register,
  student,
  teacher,
} from './harness';

/** Чат и онлайн-доска через настоящие сокеты */
describe('Чат и доска в реальном времени', () => {
  let h: Harness;
  let t: Awaited<ReturnType<typeof teacher>>;
  let s: Awaited<ReturnType<typeof student>>;
  let linkId: string;
  const sockets: Socket[] = [];
  const open = async (ns: string, who: typeof t) => {
    const socket = await connect(h, ns, who);
    sockets.push(socket);
    return socket;
  };

  beforeAll(async () => {
    h = await createHarness();
    t = await teacher(h);
    s = await student(h);
    linkId = await link(h, t, s);
  });
  afterAll(async () => {
    sockets.forEach((x) => x.disconnect());
    await h?.close();
  });

  it('без токена и неподтверждённому преподавателю сокет не открывается', async () => {
    await expect(
      connect(h, '/chat', { ...s, token: 'broken' }),
    ).rejects.toThrow('unauthorized');
    const pending = await register(h, 'TEACHER');
    await expect(connect(h, '/board', pending)).rejects.toThrow('unauthorized');
  });

  it('личный чат пары: сообщение доходит до собеседника', async () => {
    const list = await h
      .http()
      .get('/chat/conversations')
      .set(auth(s))
      .expect(200);
    const direct = list.body.find(
      (c: { linkId: string }) => c.linkId === linkId,
    );
    expect(direct).toBeTruthy();

    const teacherSocket = await open('/chat', t);
    const studentSocket = await open('/chat', s);
    await emitAck(teacherSocket, 'join', { conversationId: direct.id });
    await emitAck(studentSocket, 'join', { conversationId: direct.id });

    const received = nextEvent<{ text: string; senderName: string }>(
      teacherSocket,
      'message',
    );
    const ack = await emitAck(studentSocket, 'message', {
      conversationId: direct.id,
      text: 'Здравствуйте! Не понял задачу 13',
    });
    expect(ack.ok).toBe(true);
    expect(await received).toMatchObject({
      text: 'Здравствуйте! Не понял задачу 13',
      senderName: 'Петя Сидоров',
    });

    const unread = await h.http().get('/chat/unread').set(auth(t)).expect(200);
    expect(unread.body.total).toBe(1);
  });

  it('чужой человек не заходит в чужую беседу', async () => {
    const outsider = await student(h, 'Посторонний');
    const list = await h
      .http()
      .get('/chat/conversations')
      .set(auth(s))
      .expect(200);
    const socket = await open('/chat', outsider);
    const ack = await emitAck(socket, 'join', {
      conversationId: list.body[0].id,
    });
    expect(ack.ok).toBe(false);
  });

  it('доска: правки и курсор доходят, сцена сохраняется после выхода', async () => {
    const main = await h
      .http()
      .get('/boards/main')
      .query({ linkId })
      .set(auth(t))
      .expect(200);
    const boardId = main.body.id;

    const teacherSocket = await open('/board', t);
    const studentSocket = await open('/board', s);
    const joined = await emitAck<{ ok: boolean; elements: unknown[] }>(
      teacherSocket,
      'board:join',
      { boardId },
    );
    expect(joined).toMatchObject({
      ok: true,
      elements: [],
      paper: 'grid',
      paperRevision: 0,
      backgroundColor: null,
      gridColor: null,
      gridOpacity: 21,
    });
    expect(
      await emitAck(studentSocket, 'board:paper', { boardId, paper: 'large' }),
    ).toMatchObject({ ok: false });
    await emitAck(studentSocket, 'board:join', { boardId });

    expect(
      await emitAck(teacherSocket, 'board:paper', {
        boardId,
        paper: 'invalid',
      }),
    ).toMatchObject({ ok: false });
    for (const invalid of [
      { backgroundColor: 'url(example)' },
      { gridColor: '#abcd' },
      { gridOpacity: null },
      { gridOpacity: 101 },
      { gridOpacity: -1 },
      { gridOpacity: 1.5 },
      { expectedRevision: -1 },
    ]) {
      expect(
        await emitAck(teacherSocket, 'board:paper', {
          boardId,
          paper: 'grid',
          ...invalid,
        }),
      ).toMatchObject({ ok: false });
    }
    const colors = {
      backgroundColor: '#164637',
      gridColor: '#eeeeee',
      gridOpacity: 0,
    };
    const paper = nextEvent(studentSocket, 'board:paper');
    expect(
      await emitAck(teacherSocket, 'board:paper', {
        boardId,
        paper: 'ruled',
        ...colors,
        expectedRevision: 0,
      }),
    ).toMatchObject({ ok: true, paperRevision: 1 });
    expect(await paper).toMatchObject({
      id: boardId,
      paper: 'ruled',
      paperRevision: 1,
      ...colors,
    });
    expect(
      await emitAck(studentSocket, 'board:paper', {
        boardId,
        paper: 'plain',
        expectedRevision: 0,
      }),
    ).toMatchObject({
      conflict: true,
      paper: 'ruled',
      paperRevision: 1,
      ...colors,
    });
    const element = {
      id: 'rect-1',
      type: 'rectangle',
      version: 3,
      versionNonce: 42,
      x: 10,
      y: 20,
      width: 100,
      height: 50,
    };
    const update = nextEvent<{ elements: { id: string }[] }>(
      studentSocket,
      'board:update',
    );
    await emitAck(teacherSocket, 'board:update', {
      boardId,
      elements: [
        element,
        { id: 'bad', type: 'iframe', version: 1, versionNonce: 1 },
      ],
    });
    // встраиваемые страницы сервер отбрасывает
    expect((await update).elements.map((e) => e.id)).toEqual(['rect-1']);

    const cursor = nextEvent<{ name: string; x: number }>(
      teacherSocket,
      'board:cursor',
    );
    studentSocket.emit('board:cursor', { boardId, x: 5, y: 6 });
    expect(await cursor).toMatchObject({ name: 'Петя Сидоров', x: 5 });

    // старая версия того же элемента не перетирает новую
    await emitAck(studentSocket, 'board:update', {
      boardId,
      elements: [{ ...element, version: 2, x: 999 }],
    });

    await emitAck(teacherSocket, 'board:leave', { boardId });
    await emitAck(studentSocket, 'board:leave', { boardId });
    // последний участник вышел — сцена записана в базу
    await new Promise((r) => setTimeout(r, 300));
    const saved = await h.prisma.board.findUniqueOrThrow({
      where: { id: boardId },
    });
    expect(saved.paper).toBe('ruled');
    expect(
      await emitAck(studentSocket, 'board:join', { boardId }),
    ).toMatchObject({ paper: 'ruled', paperRevision: 1, ...colors });
    // Старый клиент меняет только формат, сохраняя выбранные цвета.
    expect(
      await emitAck(studentSocket, 'board:paper', { boardId, paper: 'large' }),
    ).toMatchObject({ paperRevision: 2, ...colors });
    const reset = { backgroundColor: null, gridColor: null, gridOpacity: 100 };
    expect(
      await emitAck(studentSocket, 'board:paper', {
        boardId,
        paper: 'grid',
        ...reset,
        expectedRevision: 2,
      }),
    ).toMatchObject({ paperRevision: 3, ...reset });
    await emitAck(studentSocket, 'board:leave', { boardId });
    expect(saved.elements).toEqual([
      expect.objectContaining({ id: 'rect-1', x: 10, version: 3 }),
    ]);
  });

  it('удалить доску может только преподаватель, тетрадь — никто', async () => {
    const extra = await h
      .http()
      .post('/boards')
      .set(auth(s))
      .send({ linkId, title: 'Черновик' })
      .expect(201);
    await h.http().delete(`/boards/${extra.body.id}`).set(auth(s)).expect(403);
    await h.http().delete(`/boards/${extra.body.id}`).set(auth(t)).expect(200);
    const main = await h
      .http()
      .get('/boards/main')
      .query({ linkId })
      .set(auth(t))
      .expect(200);
    await h.http().delete(`/boards/${main.body.id}`).set(auth(t)).expect(400);
  });
});
