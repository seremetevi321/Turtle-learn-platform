import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { AnswerType, Prisma } from '@prisma/client';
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
  | 'tags';

/** Заголовки столбцов — по смыслу, а не по точному написанию */
const HEADERS: [Column, RegExp][] = [
  // Порядок важен: первым срабатывает более точное правило.
  // «№ задачи» — это код задачи в сборнике, а «№ ЕГЭ» — номер в КИМ.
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

interface ParsedRow {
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

    const report: ImportReport = {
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

    for (const sheet of sheets) {
      // Листы с инструкцией и примерами из шаблона не импортируем
      if (/инструк|как заполн|пример|readme|справк/i.test(sheet.name)) continue;
      const layout = detectColumns(sheet);
      if (!layout) continue;
      recognized = true;
      const { headerRow, columns } = layout;

      const get = (r: number, key: Column) => {
        const col = columns.get(key);
        return col ? (sheet.cells.get(r)?.get(col) ?? '').trim() : '';
      };

      const rows = new Set([...sheet.cells.keys(), ...sheet.images.keys()]);
      for (const r of [...rows]
        .filter((r) => Number.isSafeInteger(r) && r > headerRow)
        .sort((a, b) => a - b)) {
        if (parsed.length + report.errors.length >= MAX_ROWS) {
          report.warnings.push(
            `Обработаны первые ${MAX_ROWS} строк — остальные загрузите отдельным файлом`,
          );
          break;
        }
        // Картинки строки: вставленные в таблицу и перечисленные по имени
        // файла (из архива). Одинаковые — один раз: в таблице часто есть и
        // превью, и путь к той же картинке.
        const images: ImageBlob[] = [...(sheet.images.get(r) ?? [])];
        const missingFiles: string[] = [];
        for (const name of splitNames(get(r, 'image'))) {
          if (!/\.[a-z0-9]{2,5}$/i.test(name)) continue;
          const file = findFile(name);
          if (file) images.unshift(file);
          else missingFiles.push(name);
        }
        const condition = get(r, 'condition') || get(r, 'conditionPlain');
        // Условия текстом нет — тогда условие картинкой
        if (!condition) {
          const name = get(r, 'conditionImage');
          const file = name ? findFile(name) : undefined;
          if (file) images.push(file);
        }
        dedupeImages(images);
        const answer = get(r, 'answer');
        const numberText = get(r, 'number');
        if (!condition && !answer && !numberText && !images.length) continue;

        const fail = (message: string) =>
          report.errors.push({ sheet: sheet.name, row: r, message });

        const examText = get(r, 'exam');
        const exam =
          (examText ? examFromText(examText, get(r, 'subject')) : undefined) ??
          defaultExam ??
          examFromText(sheet.name, get(r, 'subject'));
        if (!exam) {
          fail(
            'Не понятен экзамен: добавьте столбец «Экзамен» или выберите экзамен при импорте',
          );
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

        const id = get(r, 'id');
        parsed.push({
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

    const existing = await this.prisma.bankTask.findMany({
      where: {
        ownerTeacherId,
        archivedAt: null,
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

  /** xlsx как есть или zip: таблица + файлы к заданиям */
  private async unpack(upload: { buffer: Buffer; originalname: string }) {
    const extraFiles = new Map<string, ImageBlob>();
    const zip = await archive(upload.buffer);
    if (zip.file('xl/workbook.xml')) return { workbook: zip, extraFiles };
    const entries = Object.values(zip.files).filter(
      (f) => !f.dir && !f.name.startsWith('__MACOSX/'),
    );
    const table = entries.find((f) => f.name.toLowerCase().endsWith('.xlsx'));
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
