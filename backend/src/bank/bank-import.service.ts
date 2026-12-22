import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { AnswerType, Prisma } from '@prisma/client';
import { answerError, formulaError, fingerprints } from './task-validation';
import { createHash } from 'crypto';
import { archive, readEntry } from './archive';
import { basename, extname } from 'path';
import { PrismaService } from '../prisma/prisma.service';
import { ProfileResolverService } from '../common/profile-resolver.service';
import { saveUploadBuffer } from '../uploads/upload-files';
import { matchesSignature } from '../uploads/file-signature';
import { BankService } from './bank.service';
import {
  answerTypeFromText,
  guessAnswerType,
  parseNumber,
} from './answer-check';
import { examFromText, examNumber, findExam, type ExamDef } from './exams';
import { readXlsx, type ImageBlob, type SheetData } from './xlsx-reader';

const MAX_ROWS = 5000;
const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp']);
const FILE_EXT = new Set([
  '.txt',
  '.csv',
  '.xlsx',
  '.xls',
  '.ods',
  '.odt',
  '.docx',
  '.doc',
  '.pdf',
  ...IMAGE_EXT,
]);

type Column =
  | 'exam'
  | 'subject'
  | 'number'
  | 'condition'
  | 'answer'
  | 'answerType'
  | 'topic'
  | 'solution'
  | 'source'
  | 'id'
  | 'image'
  | 'files'
  | 'conditionImage'
  | 'conditionPlain'
  | 'prototype'
  | 'tags'
  | 'subtopic'
  | 'hint'
  | 'difficulty'
  | 'year'
  | 'page'
  | 'bookNumber'
  | 'blockKey'
  | 'context'
  | 'review';

/** Заголовки столбцов — по смыслу, а не по точному написанию */
const HEADERS: [Column, RegExp][] = [
  // Порядок важен: первым срабатывает более точное правило.
  // «№ задачи» — это код задачи в сборнике, а «№ ЕГЭ» — номер в КИМ.
  ['bookNumber', /^номер в книге|^№ в книге|^задача в книге/],
  ['page', /^страниц|^стр\./],
  ['subtopic', /^подтем/],
  ['difficulty', /^сложн|^уровень/],
  ['year', /^год/],
  ['hint', /^подсказ/],
  ['blockKey', /^блок/],
  ['context', /^общее условие|^контекст/],
  ['review', /^проверка|^проверить|^сомнения/],
  ['id', /^id$|^код|идентиф|^№ ?задачи|номер задачи|номер в сборнике/],
  ['answerType', /тип ответа|^тип$|формат ответа|как провер/],
  ['conditionImage', /услови\S* картинк|картинкой/],
  ['conditionPlain', /текст.*(прост|plain|без)/],
  ['condition', /услов|^текст|формулировк/],
  ['answer', /ответ/],
  ['solution', /решени|разбор|пояснен/],
  ['prototype', /^прототип$|^группа|прототип задач/],
  ['tags', /^теги?$|^метк/],
  ['number', /номер|^№|^n$|^no$/],
  ['exam', /экзамен|^exam/],
  ['subject', /предмет/],
  ['topic', /тема/],
  ['source', /источник/],
  ['image', /картин|рисун|изображ|фото/],
  ['files', /файл/],
];

type Cells = Partial<Record<Column, string>>;
type PreviewRow = {
  sheet: string;
  row: number;
  cells: Cells;
  issue?: string;
  similar?: boolean;
  duplicate?: boolean;
  excluded?: boolean;
  imageCount: number;
  fileCount: number;
  thumbnails: string[];
};
interface ParsedRow {
  extra: {
    year: number | null;
    page: string | null;
    bookNumber: string | null;
    subtopic: string | null;
    tags: string[];
    hint: string | null;
    difficulty: string | null;
    blockKey: string | null;
    fingerprint: string;
    shape: string | null;
  };
  view: PreviewRow;
  row: number;
  sheet: string;
  exam: ExamDef;
  number: number;
  condition: string;
  answer: string;
  answerType: AnswerType;
  topic: string | null;
  solution: string | null;
  source: string | null;
  prototype: string | null;
  externalId: string;
  explicitId: boolean;
  images: ImageBlob[];
  files: ImageBlob[];
}

export interface ImportReport {
  rows: PreviewRow[];
  collectionId?: string;
  dryRun: boolean;
  created: number;
  updated: number;
  skipped: number;
  errors: { sheet: string; row: number; message: string }[];
  warnings: string[];
  preview: {
    sheet: string;
    row: number;
    exam: string;
    number: number;
    condition: string;
    answer: string;
    answerType: AnswerType;
    images: number;
    files: number;
    duplicate: boolean;
  }[];
}

function splitNames(text: string) {
  return text
    .split(/[,;\n]/)
    .map((n) => n.trim())
    .filter(Boolean);
}

function dedupeImages(images: ImageBlob[]) {
  const seen = new Set<string>();
  for (let i = 0; i < images.length; i++) {
    const hash = createHash('sha1').update(images[i].buffer).digest('hex');
    if (seen.has(hash)) images.splice(i--, 1);
    else seen.add(hash);
  }
}

/** Метки сборника ФИПИ → понятный источник */
function sourceFromTags(tags: string): string | null {
  const known: Record<string, string> = {
    DEMO: 'демоверсия',
    NEW: 'новое на сайте ФИПИ',
    SIM: 'аналог от автора сборника',
  };
  const parts = splitNames(tags).map((t) => known[t.toUpperCase()] ?? t);
  return parts.length ? parts.join(', ') : null;
}

function detectColumns(sheet: SheetData) {
  for (let r = 1; r <= Math.min(5, sheet.maxRow); r++) {
    const columns = new Map<Column, number>();
    for (const [col, raw] of [
      ...(sheet.cells.get(r) ?? new Map<number, string>()),
    ].sort((x, y) => x[0] - y[0])) {
      const text = raw.trim().toLowerCase();
      if (!text) continue;
      const found = HEADERS.find(
        ([key, re]) => re.test(text) && !columns.has(key),
      );
      if (found) columns.set(found[0], col);
    }
    if (
      columns.has('answer') &&
      (columns.has('condition') || columns.has('image'))
    ) {
      return { headerRow: r, columns };
    }
  }
  return null;
}

/**
 * Импорт банка заданий из Excel-таблицы.
 *
 * Столбцы узнаются по заголовкам: Экзамен, Предмет, Номер, Условие, Ответ,
 * Тип ответа, Тема, Решение, Источник, ID, Картинка, Файл. Картинки берутся
 * все, что относятся к строке: и вставленные «в ячейку», и плавающие поверх
 * неё. Файлы для информатики — в zip-архиве рядом с таблицей, в столбце
 * «Файл» их имена через запятую.
 *
 * Повторный импорт той же таблицы не создаёт дублей: строка с ID обновляет
 * задание с тем же ID, строка без ID пропускается, если такое же задание уже
 * есть.
 */
@Injectable()
export class BankImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfileResolverService,
    private readonly bank: BankService,
  ) {}

  async import(
    userId: string,
    upload: { buffer: Buffer; originalname: string },
    options: {
      target: 'base' | 'own';
      title?: string;
      edits?: string;
      dryRun: boolean;
      /** Экзамен для строк, где он не указан (в таблице нет такого столбца) */
      examCode?: string;
    },
  ): Promise<ImportReport> {
    const teacherId = await this.profiles.getTeacherProfileId(userId);
    if (options.target === 'base' && !(await this.bank.isBankAdmin(userId))) {
      throw new ForbiddenException(
        'Импортировать в базовый банк могут только его администраторы',
      );
    }
    const ownerTeacherId = options.target === 'base' ? null : teacherId;

    const defaultExam = options.examCode
      ? findExam(options.examCode)
      : undefined;
    if (options.examCode && !defaultExam) {
      throw new BadRequestException('Неизвестный экзамен');
    }
    const { workbook, extraFiles } = await this.unpack(upload);
    const findFile = (name: string) => {
      const key = name
        .replace(/\\/g, '/')
        .replace(/^\.?\//, '')
        .toLowerCase();
      return extraFiles.get(key) ?? extraFiles.get(basename(key));
    };
    const sheets = await readXlsx(workbook);

    const strict = !!options.title;
    const edits = new Map<number, Cells>();
    if (options.edits) {
      try {
        const data: unknown = JSON.parse(options.edits);
        if (!Array.isArray(data) || data.length > MAX_ROWS) throw Error();
        for (const entry of data as unknown[]) {
          if (
            !Array.isArray(entry) ||
            !Number.isInteger(entry[0]) ||
            !entry[1] ||
            typeof entry[1] !== 'object' ||
            Array.isArray(entry[1]) ||
            Object.values(entry[1] as object).some(
              (v) => typeof v !== 'string' || v.length > 10000,
            )
          )
            throw Error();
          edits.set(entry[0] as number, entry[1] as Cells);
        }
      } catch {
        throw new BadRequestException('Некорректные исправления таблицы');
      }
    }
    const report: ImportReport = {
      rows: [],
      dryRun: options.dryRun,
      created: 0,
      updated: 0,
      skipped: 0,
      errors: [],
      warnings: [],
      preview: [],
    };
    const parsed: ParsedRow[] = [];
    let recognized = false;
    let budget = 2 * 1024 * 1024;
    let characters = 0;
    const hashes = new WeakMap<ImageBlob, string>();
    const mediaHash = (blob: ImageBlob) => {
      let hash = hashes.get(blob);
      if (!hash) {
        hash = createHash('sha256').update(blob.buffer).digest('hex');
        hashes.set(blob, hash);
      }
      return hash;
    };

    for (const sheet of sheets) {
      // Листы с инструкцией и примерами из шаблона не импортируем
      if (/инструк|как заполн|пример|readme|справк/i.test(sheet.name)) continue;
      const layout = detectColumns(sheet);
      if (!layout) continue;
      recognized = true;
      const { headerRow, columns } = layout;

      const original = (r: number, key: Column) => {
        const col = columns.get(key);
        return col ? (sheet.cells.get(r)?.get(col) ?? '').trim() : '';
      };

      const rows = new Set([...sheet.cells.keys(), ...sheet.images.keys()]);
      for (const r of [...rows]
        .filter((r) => Number.isSafeInteger(r) && r > headerRow)
        .sort((a, b) => a - b)) {
        if (
          ![...columns.keys()].some((k) => original(r, k)) &&
          !sheet.images.has(r)
        )
          continue;
        if (report.rows.length >= MAX_ROWS)
          throw new BadRequestException(
            'Разделите файл на части по 5000 строк',
          );
        if (report.rows.length % 50 === 49)
          await new Promise<void>((resolve) => setImmediate(resolve));
        const edit = edits.get(report.rows.length);
        const cells: Cells = {};
        for (const [key] of HEADERS) {
          const value =
            edit && Object.prototype.hasOwnProperty.call(edit, key)
              ? edit[key]!.trim()
              : original(r, key);
          if (value) cells[key] = value;
          characters += value.length;
        }
        if (characters > 6_000_000)
          throw new BadRequestException(
            'Слишком много текста. Разделите таблицу на части.',
          );
        const get = (_: number, key: Column) => cells[key] ?? '';
        const view: PreviewRow = {
          sheet: sheet.name,
          row: r,
          cells,
          thumbnails: [],
          imageCount: 0,
          fileCount: 0,
        };
        report.rows.push(view);
        if (
          edit &&
          Object.prototype.hasOwnProperty.call(edit, 'exclude') &&
          (edit as Record<string, string>).exclude === '1'
        ) {
          view.excluded = true;
          report.skipped++;
          continue;
        }
        const warningStart = report.warnings.length;
        // Картинки строки: вставленные в таблицу и перечисленные по имени
        // файла (из архива). Одинаковые — один раз: в таблице часто есть и
        // превью, и путь к той же картинке.
        const images: ImageBlob[] = [...(sheet.images.get(r) ?? [])];
        const missingFiles: string[] = [];
        for (const name of splitNames(get(r, 'image'))) {
          if (!/\.[a-z0-9]{2,5}$/i.test(name) && !strict) continue;
          const file = findFile(name);
          if (file) images.unshift(file);
          else missingFiles.push(name);
        }
        let condition = get(r, 'condition') || get(r, 'conditionPlain');
        // Условия текстом нет — тогда условие картинкой
        if (!condition) {
          const name = get(r, 'conditionImage');
          const file = name ? findFile(name) : undefined;
          if (file) images.push(file);
          else if (name) missingFiles.push(name);
        }
        dedupeImages(images);
        const answer = get(r, 'answer');
        const numberText = get(r, 'number');
        if (get(r, 'context'))
          condition = [get(r, 'context'), condition].filter(Boolean).join('\n');
        view.imageCount = images.length;
        if (strict && options.dryRun)
          for (const img of images) {
            if (
              img.buffer.length <= budget &&
              IMAGE_EXT.has(img.ext) &&
              matchesSignature(img.ext, img.buffer)
            ) {
              budget -= img.buffer.length;
              view.thumbnails.push(
                'data:image/' +
                  (img.ext === '.jpg' ? 'jpeg' : img.ext.slice(1)) +
                  ';base64,' +
                  img.buffer.toString('base64'),
              );
            }
          }
        const fail = (message: string) => {
          view.issue = message;
          report.errors.push({ sheet: sheet.name, row: r, message });
        };
        const examText = get(r, 'exam');
        const exam = examText
          ? examFromText(examText, get(r, 'subject'))
          : (examFromText(sheet.name, get(r, 'subject')) ?? defaultExam);
        if (!exam) {
          fail(
            'Не понятен экзамен: добавьте столбец «Экзамен» или выберите экзамен при импорте',
          );
          continue;
        }
        cells.exam = exam.code;
        const subject = get(r, 'subject').toLowerCase();
        if (
          strict &&
          subject &&
          !exam.subject.toLowerCase().startsWith(subject)
        ) {
          fail('Предмет не совпадает с экзаменом');
          continue;
        }
        const number = parseNumber(numberText.replace(/^№\s*/, ''));
        if (number === null || !Number.isInteger(number)) {
          fail('Не указан номер задания');
          continue;
        }
        if (!examNumber(exam.code, number)) {
          fail(
            `№${number} нет среди заданий с кратким ответом (${exam.title})`,
          );
          continue;
        }
        if (!answer) {
          fail('Нет ответа');
          continue;
        }
        if (!condition && !images.length) {
          fail('Нет ни условия, ни картинки');
          continue;
        }
        const typeText = get(r, 'answerType');
        const answerType =
          answerTypeFromText(typeText) ?? guessAnswerType(answer);
        if (typeText && !answerTypeFromText(typeText)) {
          report.warnings.push(
            `${sheet.name}, строка ${r}: тип ответа «${typeText}» не распознан — определён автоматически`,
          );
        }

        for (const name of missingFiles) {
          report.warnings.push(
            `${sheet.name}, строка ${r}: картинка «${name}» не найдена в архиве`,
          );
        }
        const usable = images.filter((img) => IMAGE_EXT.has(img.ext));
        if (usable.length < images.length) {
          report.warnings.push(
            `${sheet.name}, строка ${r}: картинки в формате ${[...new Set(images.filter((i) => !IMAGE_EXT.has(i.ext)).map((i) => i.ext))].join(', ')} пропущены — нужны PNG, JPG, GIF или WEBP`,
          );
        }
        // Содержимое должно совпадать с расширением: переименованный файл не сохраняем
        for (const img of usable.filter(
          (i) => !matchesSignature(i.ext, i.buffer),
        )) {
          report.warnings.push(
            `${sheet.name}, строка ${r}: «${img.name}» не похож на картинку ${img.ext} — пропущен`,
          );
          usable.splice(usable.indexOf(img), 1);
        }

        const files: ImageBlob[] = [];
        for (const name of splitNames(get(r, 'files'))) {
          const file = findFile(name);
          if (!file) {
            report.warnings.push(
              `${sheet.name}, строка ${r}: файл «${name}» не найден в архиве`,
            );
          } else if (!FILE_EXT.has(file.ext)) {
            report.warnings.push(
              `${sheet.name}, строка ${r}: файл «${name}» — неподдерживаемый тип`,
            );
          } else if (!matchesSignature(file.ext, file.buffer)) {
            report.warnings.push(
              `${sheet.name}, строка ${r}: содержимое файла «${name}» не совпадает с расширением ${file.ext} — пропущен`,
            );
          } else {
            files.push(file);
          }
        }

        view.fileCount = files.length;
        if (strict && warningStart < report.warnings.length) {
          fail(report.warnings[warningStart]);
          continue;
        }
        cells.answerType = answerType;
        const year = get(r, 'year');
        const levels: Record<string, string> = {
          базовая: 'basic',
          повышенная: 'advanced',
          высокая: 'hard',
          basic: 'basic',
          advanced: 'advanced',
          hard: 'hard',
          '1': 'basic',
          '2': 'advanced',
          '3': 'hard',
        };
        const level = get(r, 'difficulty').toLowerCase();
        const tags = splitNames(get(r, 'tags')).map((t) => t.toLowerCase());
        const review = get(r, 'review');
        const key = get(r, 'blockKey');
        if (strict) {
          if (review && !/^(нет|ок|ok|проверено|0)$/i.test(review)) {
            fail('Сверьте с оригиналом. ' + review.slice(0, 200));
            continue;
          }
          if (year && (!/^\d{4}$/.test(year) || +year < 1900 || +year > 2100)) {
            fail('Укажите год от 1900 до 2100');
            continue;
          }
          if (level && !Object.prototype.hasOwnProperty.call(levels, level)) {
            fail('Сложность должна быть базовой, повышенной или высокой');
            continue;
          }
          if (key && (exam.code !== 'OGE_MATH' || number > 5)) {
            fail('Блок доступен для №1–5 ОГЭ по математике');
            continue;
          }
          if (
            condition.length > 10000 ||
            get(r, 'solution').length > 10000 ||
            get(r, 'hint').length > 1500 ||
            tags.length > 20 ||
            tags.some((t) => t.length > 50) ||
            ['topic', 'subtopic', 'prototype', 'blockKey'].some(
              (k) => get(r, k as Column).length > 120,
            ) ||
            get(r, 'bookNumber').length > 80 ||
            get(r, 'page').length > 40 ||
            get(r, 'source').length > 200 ||
            get(r, 'id').length > 180 ||
            usable.length > 10 ||
            files.length > 10 ||
            Object.values(cells).some((v) => v.includes('\0'))
          ) {
            fail('Сократите текст или число вложений');
            continue;
          }
          const issue =
            answerError(answer, answerType) ||
            formulaError(condition, get(r, 'solution'), get(r, 'hint'));
          if (issue) {
            fail(issue);
            continue;
          }
        }
        const extra = {
          ...fingerprints(
            exam.code,
            number,
            condition,
            [...usable, ...files].map(mediaHash),
          ),
          year: year ? Number(year) : null,
          subtopic: cells.subtopic ?? null,
          difficulty: level ? levels[level] : null,
          page: cells.page ?? null,
          bookNumber: cells.bookNumber ?? null,
          tags,
          hint: cells.hint ?? null,
          blockKey: key || null,
        };
        const id = get(r, 'id');
        parsed.push({
          extra,
          view,
          row: r,
          sheet: sheet.name,
          exam,
          number,
          condition,
          answer,
          answerType,
          topic: get(r, 'topic') || null,
          solution: get(r, 'solution') || null,
          source: get(r, 'source') || sourceFromTags(get(r, 'tags')),
          prototype: get(r, 'prototype') || null,
          externalId:
            id ||
            `h:${createHash('sha1')
              .update(`${exam.code}|${number}|${condition}|${answer}`)
              .digest('hex')
              .slice(0, 16)}`,
          explicitId: Boolean(id),
          images: usable,
          files,
        });
      }
    }

    if (!recognized) {
      throw new BadRequestException(
        'Не нашли строку заголовков: нужны хотя бы столбцы «Условие» и «Ответ»',
      );
    }

    if (options.title)
      return this.collect(
        userId,
        teacherId,
        ownerTeacherId,
        options.title,
        parsed,
        report,
        mediaHash,
      );
    const existing = await this.prisma.bankTask.findMany({
      where: {
        ownerTeacherId,
        archivedAt: null,
        collectionId: null,
        externalId: { in: parsed.map((p) => p.externalId) },
      },
      select: { id: true, externalId: true },
    });
    const existingByExt = new Map(existing.map((e) => [e.externalId, e.id]));
    const seenInFile = new Set<string>();

    const saved = new Map<ImageBlob, Promise<string>>();
    for (const row of parsed) {
      const existingId = existingByExt.get(row.externalId);
      const duplicateInFile = seenInFile.has(row.externalId);
      seenInFile.add(row.externalId);
      if (report.preview.length < 50) {
        report.preview.push({
          sheet: row.sheet,
          row: row.row,
          exam: row.exam.title,
          number: row.number,
          condition: row.condition.slice(0, 300),
          answer: row.answer,
          answerType: row.answerType,
          images: row.images.length,
          files: row.files.length,
          duplicate: Boolean(existingId && !row.explicitId) || duplicateInFile,
        });
      }
      if (duplicateInFile || (existingId && !row.explicitId)) {
        report.skipped++;
        continue;
      }
      if (options.dryRun) {
        if (existingId) report.updated++;
        else report.created++;
        continue;
      }

      const save = (blob: ImageBlob) => {
        if (!saved.has(blob))
          saved.set(
            blob,
            saveUploadBuffer(
              this.prisma,
              userId,
              blob.buffer,
              blob.ext,
              blob.name,
            ),
          );
        return saved.get(blob)!;
      };
      const data = {
        examCode: row.exam.code,
        number: row.number,
        topic: row.topic,
        condition: row.condition,
        answer: row.answer,
        answerType: row.answerType,
        solution: row.solution,
        source: row.source,
        prototype: row.prototype,
        images: await Promise.all(row.images.map(save)),
        attachments: await Promise.all(row.files.map(save)),
      } satisfies Prisma.BankTaskUpdateInput;

      if (existingId) {
        await this.prisma.bankTask.update({ where: { id: existingId }, data });
        report.updated++;
      } else {
        await this.prisma.bankTask.create({
          data: { ...data, ownerTeacherId, externalId: row.externalId },
        });
        report.created++;
      }
    }
    return report;
  }

  private async collect(
    userId: string,
    teacherId: string,
    ownerTeacherId: string | null,
    title: string,
    rows: ParsedRow[],
    report: ImportReport,
    mediaHash: (b: ImageBlob) => string,
  ) {
    const keys = rows.map((r) => r.extra.fingerprint);
    const shapes = rows.flatMap((r) => (r.extra.shape ? [r.extra.shape] : []));
    const external = rows.map((r) =>
      r.explicitId ? r.externalId : 'h:' + r.extra.fingerprint,
    );
    const where = { ownerTeacherId, archivedAt: null };
    const existing = await this.prisma.bankTask.findMany({
      where: {
        ...where,
        OR: [
          { fingerprint: { in: keys } },
          { shape: { in: shapes } },
          { externalId: { in: external } },
        ],
      },
      select: {
        fingerprint: true,
        shape: true,
        externalId: true,
        answer: true,
      },
    });
    const byId = new Map(
      existing
        .filter((r) => r.externalId)
        .map((r) => [r.externalId, r.fingerprint]),
    );
    const seen = new Map(
      existing
        .filter((r) => r.fingerprint)
        .map((r) => [r.fingerprint, r.answer]),
    );
    const similar = new Set(existing.map((r) => r.shape));
    const blocks = new Map<string, ParsedRow[]>();
    const fail = (row: ParsedRow, message: string) => {
      row.view.issue = message;
      report.errors.push({ sheet: row.sheet, row: row.row, message });
    };
    for (const [i, row] of rows.entries()) {
      const { fingerprint, shape, blockKey } = row.extra;
      row.externalId = external[i];
      if (
        byId.has(row.externalId) &&
        byId.get(row.externalId) !== fingerprint
      ) {
        fail(row, 'Этот ID уже занят другим условием. Задайте уникальный ID.');
        continue;
      }
      if (seen.has(fingerprint)) {
        if (seen.get(fingerprint) !== row.answer)
          fail(row, 'Для этого условия уже есть другой ответ. Сверьте ключ.');
        else {
          row.view.duplicate = true;
          report.skipped++;
        }
        continue;
      }
      if (shape && similar.has(shape)) row.view.similar = true;
      if (shape) similar.add(shape);
      seen.set(fingerprint, row.answer);
      byId.set(row.externalId, fingerprint);
      if (blockKey) {
        if (!blocks.has(blockKey)) blocks.set(blockKey, []);
        blocks.get(blockKey)!.push(row);
      }
    }
    for (const [key, group] of blocks) {
      if (
        group.length !== 5 ||
        new Set(group.map((t) => t.number)).size !== 5 ||
        new Set(group.map((t) => t.view.cells.context ?? '')).size !== 1
      ) {
        for (const row of group)
          fail(
            row,
            'Блок «' +
              key +
              '» требует №1–5 по одному разу с одинаковым общим условием',
          );
      }
    }
    const ready = rows.filter((r) => !r.view.issue && !r.view.duplicate);
    report.created = ready.length;
    if (report.dryRun) return report;
    if (report.errors.length)
      throw new BadRequestException(
        'Исправьте или исключите строки с ошибками перед импортом',
      );
    if (!ready.length)
      throw new BadRequestException('Нет новых заданий для импорта');
    const saved = new Map<string, Promise<string>>();
    const save = (blob: ImageBlob) => {
      const key = mediaHash(blob) + blob.ext;
      if (!saved.has(key))
        saved.set(
          key,
          saveUploadBuffer(
            this.prisma,
            userId,
            blob.buffer,
            blob.ext,
            blob.name,
          ),
        );
      return saved.get(key)!;
    };
    const data: Prisma.BankTaskCreateManyInput[] = [];
    for (const row of ready) {
      data.push({
        ...row.extra,
        ownerTeacherId,
        externalId: row.externalId,
        examCode: row.exam.code,
        number: row.number,
        topic: row.topic,
        condition: row.condition,
        answer: row.answer,
        answerType: row.answerType,
        solution: row.solution,
        source: row.source,
        prototype: row.prototype,
        images: await Promise.all(row.images.map(save)),
        attachments: await Promise.all(row.files.map(save)),
      });
    }
    report.collectionId = await this.prisma.$transaction(
      async (tx) => {
        // Сериализуем только запись импортов одного банка. Повторный клик не создаст копию.
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${ownerTeacherId ?? 'shared'}))::text`;
        const collision = await tx.bankTask.findFirst({
          where: {
            ...where,
            OR: [
              { fingerprint: { in: ready.map((r) => r.extra.fingerprint) } },
              { externalId: { in: ready.map((r) => r.externalId) } },
            ],
          },
          select: { id: true },
        });
        if (collision)
          throw new BadRequestException(
            'Банк изменился. Проверьте таблицу ещё раз',
          );
        const batch = await tx.bankCollection.create({
          data: {
            authorId: teacherId,
            title,
            state: ownerTeacherId ? 'PRIVATE' : 'SHARED',
            imported: ready.length,
            skipped: report.skipped,
          },
        });
        for (let i = 0; i < data.length; i += 250)
          await tx.bankTask.createMany({
            data: data
              .slice(i, i + 250)
              .map((r) => ({ ...r, collectionId: batch.id })),
          });
        return batch.id;
      },
      { timeout: 30000, maxWait: 10000 },
    );
    report.rows = [];
    return report;
  }

  /** xlsx как есть или zip: таблица + файлы к заданиям */
  private async unpack(upload: { buffer: Buffer; originalname: string }) {
    const extraFiles = new Map<string, ImageBlob>();
    const zip = await archive(upload.buffer);
    if (zip.file('xl/workbook.xml')) return { workbook: zip, extraFiles };
    const entries = Object.values(zip.files).filter(
      (f) => !f.dir && !f.name.startsWith('__MACOSX/'),
    );
    if (
      entries.filter((f) => f.name.toLowerCase().endsWith('.xlsx')).length >
        1 &&
      !entries.some((e) => e.name.toLowerCase().endsWith('tasks.xlsx'))
    )
      throw new BadRequestException(
        'Если таблиц несколько, назовите основную tasks.xlsx',
      );
    const table =
      entries.find((e) => basename(e.name).toLowerCase() === 'tasks.xlsx') ??
      entries.find((f) => f.name.toLowerCase().endsWith('.xlsx'));
    if (!table) {
      throw new BadRequestException('В архиве нет таблицы .xlsx');
    }
    // Пути в таблице считаются от папки, где лежит сама таблица:
    // «images/1.1.png» рядом с ege/table.xlsx — это ege/images/1.1.png.
    // По одному имени файла ищем, только если такое имя в архиве одно:
    // images/1.1.png и conditions/1.1.png — разные картинки.
    const baseDir = table.name.includes('/')
      ? table.name.slice(0, table.name.lastIndexOf('/') + 1)
      : '';
    const byName = new Map<string, ImageBlob | null>();
    for (const entry of entries) {
      if (entry === table) continue;
      const name = basename(entry.name);
      const blob = {
        buffer: await readEntry(zip, entry),
        ext: extname(name).toLowerCase(),
        name,
      };
      const relative = entry.name.startsWith(baseDir)
        ? entry.name.slice(baseDir.length)
        : entry.name;
      extraFiles.set(relative.toLowerCase(), blob);
      const key = name.toLowerCase();
      byName.set(key, byName.has(key) ? null : blob);
    }
    for (const [key, blob] of byName) {
      if (blob && !extraFiles.has(key)) extraFiles.set(key, blob);
    }
    return {
      workbook: await archive(
        await readEntry(zip, table, 100 * 1024 * 1024),
        zip,
      ),
      extraFiles,
    };
  }
}
