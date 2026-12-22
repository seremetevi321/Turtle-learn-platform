import { readFile } from 'fs/promises';
import { archive } from '../../src/bank/archive';
import { readXlsx } from '../../src/bank/xlsx-reader';
import { Workbook } from 'exceljs';
import { resolve } from 'path';
import * as JSZip from 'jszip';
import {
  admin,
  auth,
  createHarness,
  link,
  student,
  teacher,
  type Harness,
  type Session,
} from './harness';

describe('Сборники, публикация и повторение ошибок', () => {
  let h: Harness,
    t: Session,
    other: Session,
    boss: Session,
    s: Session,
    linkId: string;
  const examCode = 'OGE_MATH';
  const url = '/teacher/bank';
  beforeAll(async () => {
    h = await createHarness();
    t = await teacher(h);
    other = await teacher(h);
    boss = await admin(h);
    s = await student(h);
    linkId = await link(h, t, s);
  });
  afterAll(() => h?.close());
  function upload(buffer: Buffer, dry = true, edits = '[]', target = 'own') {
    return h
      .http()
      .post(url + '/import')
      .query({ target, dryRun: dry ? '1' : '0', examCode })
      .set(auth(t))
      .field('title', 'Тестовый сборник')
      .field('edits', edits)
      .attach('file', buffer, 'tasks.zip');
  }
  async function table(rows: unknown[][]) {
    const wb = new Workbook();
    const sheets = await readXlsx(
      await archive(
        await readFile(
          resolve(__dirname, '../../../frontend/public/bank-template.xlsx'),
        ),
      ),
    );
    expect(sheets.map((s) => s.name)).toEqual([
      'Задания',
      'Примеры',
      'Инструкция',
    ]);
    const ws = wb.addWorksheet('Задания');
    ws.addRow([...sheets[0].cells.get(1)!.values()]);
    expect(ws.columnCount).toBe(23);
    rows.forEach((values, i) => {
      ws.getRow(i + 2).values = values as string[];
    });
    return Buffer.from(await wb.xlsx.writeBuffer());
  }
  const pick = (id: string, count = 1, extra = {}) =>
    h
      .http()
      .post('/teacher/trainings/pick')
      .set(auth(t))
      .send({
        linkId,
        examCode,
        collectionId: id,
        plan: [{ number: 9, count }],
        ...extra,
      })
      .expect(201);
  it('проверяет ошибки из Excel, исправления, ведущие нули и вложения', async () => {
    const img = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    const file = await table([
      [
        examCode,
        9,
        'Запишите код на рисунке',
        '007',
        'DIGITS',
        'Тема',
        'Код',
        'Базовая',
        null,
        null,
        'Книга',
        '15',
        '001',
        2026,
        'код, тест',
        null,
        null,
        null,
        'images/1.png',
      ],
      [examCode, 9, 'Вычислите $x', '1', 'NUMBER'],
      [examCode, 9, 'Заполните ответ', '?', 'NUMBER'],
      [
        examCode,
        9,
        'Вопрос',
        '2',
        'NUMBER',
        ...Array(17).fill(null),
        'Сверить текст',
      ],
    ]);
    const zip = new JSZip();
    zip.file('tasks.xlsx', file);
    zip.file('images/1.png', img);
    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    const r = await upload(buf).expect(201);
    expect(r.body.rows).toHaveLength(4);
    expect(r.body.errors).toHaveLength(3);
    expect(r.body.rows[0].thumbnails).toHaveLength(1);
    await upload(buf, false).expect(400);
    await upload(buf, true, '[]', 'base').expect(403);
    expect(await h.prisma.bankTask.count()).toBe(0);
    const edits = JSON.stringify([
      [1, { condition: 'Найдите $x$.' }],
      [2, { answer: '3' }],
      [3, { exclude: '1' }],
    ]);
    expect((await upload(buf, true, edits).expect(201)).body.errors).toEqual(
      [],
    );
    const imp = await upload(buf, false, edits).expect(201);
    expect(imp.body.created).toBe(3);
    const row = await h.prisma.bankTask.findFirstOrThrow({
      where: { answer: '007' },
    });
    expect(row).toMatchObject({
      bookNumber: '001',
      difficulty: 'basic',
      year: 2026,
      answerType: 'DIGITS',
      tags: ['код', 'тест'],
    });
    expect(row.images).toHaveLength(1);
    expect((await upload(buf, true, edits).expect(201)).body.created).toBe(0);
  });
  it('возвращает только нерешённое, учитывает исправление, исключения и другие пары', async () => {
    const buf = await table(
      [1, 2, 3, 4].map((n) => [
        examCode,
        9,
        'Найдите корень $x=' + n + '$.',
        String(n),
        'NUMBER',
      ]),
    );
    expect((await upload(buf, true).expect(201)).body.errors).toEqual([]);
    const batch = (await upload(buf, false).expect(201)).body.collectionId;
    const [bad, good] = (await pick(batch, 2)).body.tasks;
    const assign = async (ids: string[]) => {
      const r = await h
        .http()
        .post('/teacher/trainings')
        .set(auth(t))
        .send({ linkId, examCode, title: 'Повторение', taskIds: ids })
        .expect(201);
      return '/student/trainings/' + r.body.id;
    };
    const submit = async (path: string, values: string[]) => {
      const items = (await h.http().get(path).set(auth(s)).expect(200)).body
        .items;
      await h
        .http()
        .post(path + '/submit')
        .set(auth(s))
        .send({
          answers: values.map((answer, i) => ({ itemId: items[i].id, answer })),
        })
        .expect(201);
    };
    await submit(await assign([bad.id, good.id]), ['0', good.answer]);
    expect((await pick(batch)).body.tasks[0]).toMatchObject({
      id: bad.id,
      repeatMistake: true,
    });
    expect(
      (await pick(batch, 1, { exclude: [bad.id] })).body.tasks[0].seenBefore,
    ).toBe(false);
    expect(
      (await pick(batch, 1, { repeatMistakes: false })).body.tasks[0]
        .seenBefore,
    ).toBe(false);
    const otherLink = await link(h, t, await student(h));
    expect(
      (await pick(batch, 1, { linkId: otherLink })).body.tasks[0].seenBefore,
    ).toBe(false);
    const due = () =>
      h
        .http()
        .post('/teacher/trainings/repeat-plan')
        .set(auth(t))
        .send({ linkId, examCode, collectionId: batch })
        .expect(201);
    expect((await due()).body).toEqual([{ number: 9, count: 1 }]);
    const path = await assign([bad.id]);
    expect((await due()).body).toEqual([]);
    expect((await pick(batch)).body.tasks[0].seenBefore).toBe(false);
    await submit(path, [bad.answer]);
    expect((await due()).body).toEqual([]);
    expect((await pick(batch)).body.tasks[0].seenBefore).toBe(false);
    const act = (u: Session, action: string) =>
      h
        .http()
        .post(url + '/collections/' + batch)
        .set(auth(u))
        .send({ action, note: 'Проверить' });
    const list = (u: Session) =>
      h
        .http()
        .get(url)
        .query({ examCode, collectionId: batch })
        .set(auth(u))
        .expect(200);
    expect((await list(boss)).body.total).toBe(0);
    await act(other, 'submit').expect(403);
    await act(t, 'submit').expect(201);
    await act(t, 'approve').expect(403);
    expect((await list(boss)).body.total).toBe(4);
    expect((await list(other)).body.total).toBe(0);
    await h
      .http()
      .delete(url + '/' + bad.id)
      .set(auth(t))
      .expect(400);
    await act(boss, 'reject').expect(201);
    await act(t, 'submit').expect(201);
    await act(boss, 'approve').expect(201);
    expect((await list(other)).body.total).toBe(4);
    await act(t, 'archive').expect(403);
    await act(boss, 'archive').expect(201);
    expect((await list(other)).body.total).toBe(0);
    expect((await pick(batch)).body.tasks).toHaveLength(0);
    expect(
      (await h.http().get(path).set(auth(s)).expect(200)).body.items[0].task
        .answer,
    ).toBe(bad.answer);
  });
  it('импортирует и меняет практический блок целиком', async () => {
    const buf = await table(
      ['a', 'b'].flatMap((k) =>
        Array.from({ length: 5 }, (_, i) => [
          examCode,
          i + 1,
          'Вопрос ' + i,
          '1',
          'NUMBER',
          ...Array(11).fill(null),
          k,
          'Контекст ' + k,
        ]),
      ),
    );
    const id = (await upload(buf, false).expect(201)).body.collectionId;
    const plan = Array.from({ length: 5 }, (_, i) => ({
      number: i + 1,
      count: 1,
    }));
    const first = (await pick(id, 1, { plan })).body.tasks;
    expect(first).toHaveLength(5);
    expect(
      new Set(first.map((v: { blockKey: string }) => v.blockKey)).size,
    ).toBe(1);
    const second = (await pick(id, 1, { plan, exclude: [first[0].id] })).body
      .tasks;
    expect(second[0].blockKey).not.toBe(first[0].blockKey);
  });
});
