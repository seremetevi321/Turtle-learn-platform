import { Workbook } from 'exceljs';
import * as JSZip from 'jszip';
import { BankImportService } from './bank-import.service';
import { BankService } from './bank.service';
import { PrismaService } from '../prisma/prisma.service';
import { ProfileResolverService } from '../common/profile-resolver.service';

jest.mock('../uploads/upload-files', () => {
  let n = 0;
  return {
    saveUploadBuffer: jest.fn(
      async (_p: unknown, _u: string, _b: Buffer, ext: string) =>
        `/uploads/test-${++n}${ext}`,
    ),
  };
});

// 1×1 PNG
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function setup(existing: { id: string; externalId: string }[] = []) {
  const created: Record<string, unknown>[] = [];
  const updated: Record<string, unknown>[] = [];
  const prisma = {
    bankTask: {
      findMany: jest.fn(async () => existing),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        created.push(data);
        return data;
      }),
      update: jest.fn(async (args: Record<string, unknown>) => {
        updated.push(args);
        return args;
      }),
    },
  } as unknown as PrismaService;
  const profiles = {
    getTeacherProfileId: async () => 't1',
  } as unknown as ProfileResolverService;
  const bank = { isBankAdmin: async () => true } as unknown as BankService;
  return {
    service: new BankImportService(prisma, profiles, bank),
    created,
    updated,
  };
}

async function sampleWorkbook() {
  const wb = new Workbook();
  const ws = wb.addWorksheet('ЕГЭ профиль');
  ws.addRow(['Номер', 'Условие', 'Ответ', 'Тип ответа', 'Картинка', 'ID']);
  ws.addRow([4, 'Найдите вероятность $p$…', 0.35, '', '', 'f-1']);
  ws.addRow([6, 'Решите уравнение', '3|-2', '', '', '']);
  ws.addRow([14, 'Часть 2', '1', '', '', '']);
  ws.addRow([1, '', '', '', '', '']);
  ws.addRow([2, 'Векторы на рисунке', 2.3, 'число', '', '']);
  const imageId = wb.addImage({ buffer: PNG, extension: 'png' } as never);
  ws.addImage(imageId, {
    tl: { col: 4, row: 5 },
    ext: { width: 10, height: 10 },
  });
  const sheet2 = wb.addWorksheet('Информатика');
  sheet2.addRow(['Экзамен', 'Предмет', '№', 'Условие задачи', 'Ответ', 'Файл']);
  sheet2.addRow([
    'ЕГЭ',
    'информатика',
    27,
    'Обработайте файл',
    '12 345',
    'a.txt',
  ]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe('импорт банка из Excel', () => {
  it('разбирает строки, картинки, типы ответов и ошибки', async () => {
    const { service, created } = setup();
    const report = await service.import(
      'u1',
      { buffer: await sampleWorkbook(), originalname: 'bank.xlsx' },
      { target: 'base', dryRun: false },
    );

    expect(report.errors.map((e) => [e.row, e.message])).toEqual([
      [4, expect.stringContaining('№14')],
      [5, 'Нет ответа'],
    ]);
    expect(report.created).toBe(4);
    const byNumber = Object.fromEntries(created.map((c) => [c.number, c]));
    expect(byNumber[4]).toMatchObject({
      examCode: 'EGE_MATH_PROFILE',
      answer: '0.35',
      answerType: 'NUMBER',
      externalId: 'f-1',
      ownerTeacherId: null,
    });
    expect(byNumber[6].answerType).toBe('NUMBER');
    expect(byNumber[2]).toMatchObject({
      answer: '2.3',
      images: ['/uploads/test-1.png'],
    });
    expect(byNumber[27]).toMatchObject({
      examCode: 'EGE_INF',
      answerType: 'NUMBER_LIST',
      attachments: [],
    });
    expect(report.warnings.join()).toContain('a.txt');
  });

  it('пробный прогон ничего не пишет, повтор без ID пропускается', async () => {
    const buffer = await sampleWorkbook();
    const first = setup();
    await first.service.import(
      'u1',
      { buffer, originalname: 'b.xlsx' },
      {
        target: 'own',
        dryRun: false,
      },
    );
    const hashed = first.created
      .filter((c) => String(c.externalId).startsWith('h:'))
      .map((c, i) => ({ id: `x${i}`, externalId: String(c.externalId) }));

    const again = setup([...hashed, { id: 'x-f1', externalId: 'f-1' }]);
    const report = await again.service.import(
      'u1',
      { buffer, originalname: 'b.xlsx' },
      { target: 'own', dryRun: true },
    );
    expect(again.created).toHaveLength(0);
    expect(report).toMatchObject({ created: 0, updated: 1, skipped: 3 });
  });

  it('берёт файлы к заданиям из zip-архива', async () => {
    const zip = new JSZip();
    zip.file('bank.xlsx', await sampleWorkbook());
    zip.file('files/a.txt', '1 2 3');
    const { service, created } = setup();
    await service.import(
      'u1',
      {
        buffer: await zip.generateAsync({ type: 'nodebuffer' }),
        originalname: 'bank.zip',
      },
      { target: 'own', dryRun: false },
    );
    const inf = created.find((c) => c.number === 27);
    expect(inf?.attachments).toEqual([expect.stringMatching(/\.txt$/)]);
  });

  it('видит картинки «в ячейке» (Excel 365)', async () => {
    const wb = new Workbook();
    const ws = wb.addWorksheet('ОГЭ');
    ws.addRow(['Номер', 'Условие', 'Ответ', 'Картинка']);
    ws.addRow([15, 'Найдите угол', 40, '']);
    const zip = await JSZip.loadAsync(Buffer.from(await wb.xlsx.writeBuffer()));
    const sheetPath = 'xl/worksheets/sheet1.xml';
    const sheetXml = await zip.file(sheetPath)!.async('string');
    // Ячейка D2 с картинкой: значение #VALUE! и ссылка vm на rich value
    const withImage = sheetXml.replace(
      /<row r="2"([^>]*)>([\s\S]*?)<\/row>/,
      (_m, a: string, cells: string) =>
        `<row r="2"${a}>${cells}<c r="D2" t="e" vm="1"><v>#VALUE!</v></c></row>`,
    );
    expect(withImage).not.toBe(sheetXml);
    zip.file(sheetPath, withImage);
    zip.file(
      'xl/metadata.xml',
      `<metadata xmlns:xlrd="x"><metadataTypes count="1"><metadataType name="XLRICHVALUE"/></metadataTypes>
       <futureMetadata name="XLRICHVALUE" count="1"><bk><extLst><ext><xlrd:rvb i="0"/></ext></extLst></bk></futureMetadata>
       <valueMetadata count="1"><bk><rc t="1" v="0"/></bk></valueMetadata></metadata>`,
    );
    zip.file(
      'xl/richData/rdrichvaluestructure.xml',
      `<rvStructures><s t="_localImage"><k n="_rvRel:LocalImageIdentifier" t="i"/><k n="CalcOrigin" t="i"/></s></rvStructures>`,
    );
    zip.file(
      'xl/richData/rdrichvalue.xml',
      `<rvData><rv s="0"><v>0</v><v>5</v></rv></rvData>`,
    );
    zip.file(
      'xl/richData/richValueRel.xml',
      `<richValueRels><rel r:id="rId1"/></richValueRels>`,
    );
    zip.file(
      'xl/richData/_rels/richValueRel.xml.rels',
      `<Relationships><Relationship Id="rId1" Type="image" Target="../media/image1.png"/></Relationships>`,
    );
    zip.file('xl/media/image1.png', PNG);

    const { service, created } = setup();
    const report = await service.import(
      'u1',
      {
        buffer: await zip.generateAsync({ type: 'nodebuffer' }),
        originalname: 'x.xlsx',
      },
      { target: 'own', dryRun: false },
    );
    expect(report.errors).toEqual([]);
    expect(created[0]).toMatchObject({
      examCode: 'OGE_MATH',
      number: 15,
      images: [expect.stringMatching(/\.png$/)],
    });
  });

  it('таблица сборника ФИПИ: пути к картинкам, прототипы, экзамен из настроек', async () => {
    const wb = new Workbook();
    const ws = wb.addWorksheet('Задачи');
    ws.addRow([
      '№ задачи',
      '№ ЕГЭ',
      'Раздел',
      'Тема',
      'Прототип',
      'Это прототип',
      'Теги',
      'Текст (LaTeX)',
      'Текст (простой)',
      'Картинка (файл)',
      'Картинка',
      'Ответ',
      'Ответ (число)',
      'Тип ответа',
      'Условие картинкой (файл)',
    ]);
    ws.addRow([
      '1.1',
      1,
      'Планиметрия',
      'Треугольник',
      '1.1',
      'да',
      'DEMO',
      'Найдите $\\cos A$.',
      'Найдите cos A.',
      'images/1.1.png',
      '',
      '0,9',
      0.9,
      'десятичная дробь',
      'conditions/1.1.png',
    ]);
    ws.addRow([
      '13.41',
      13,
      'Финансы',
      'Кредиты',
      '13.41',
      'да',
      'SIM',
      'Два числа',
      'Два числа',
      '',
      '',
      '19/81; 17/64',
      '',
      'несколько чисел через ;',
      'conditions/13.41.png',
    ]);
    const zip = new JSZip();
    zip.file('ege/table.xlsx', Buffer.from(await wb.xlsx.writeBuffer()));
    zip.file('ege/images/1.1.png', PNG);
    // То же имя, другая картинка: брать нужно ту, что указана в таблице
    zip.file('ege/conditions/1.1.png', Buffer.concat([PNG, Buffer.from([0])]));

    const { service, created } = setup();
    const noExam = await service.import(
      'u1',
      {
        buffer: await zip.generateAsync({ type: 'nodebuffer' }),
        originalname: 'x.zip',
      },
      { target: 'base', dryRun: true },
    );
    expect(noExam.errors[0].message).toContain('экзамен');

    const report = await service.import(
      'u1',
      {
        buffer: await zip.generateAsync({ type: 'nodebuffer' }),
        originalname: 'x.zip',
      },
      { target: 'base', dryRun: false, examCode: 'EGE_MATH_PROFILE' },
    );
    expect(report).toMatchObject({ created: 2, errors: [], warnings: [] });
    expect(created[0]).toMatchObject({
      externalId: '1.1',
      number: 1,
      topic: 'Треугольник',
      prototype: '1.1',
      condition: 'Найдите $\\cos A$.',
      answerType: 'NUMBER',
      source: 'демоверсия',
      images: [expect.stringMatching(/\.png$/)],
    });
    expect(created[1]).toMatchObject({ number: 13, answerType: 'NUMBER_LIST' });
  });
});
