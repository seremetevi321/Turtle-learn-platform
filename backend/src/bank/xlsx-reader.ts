import * as JSZip from 'jszip';
import { basename, extname, posix } from 'path';

/**
 * Минимальное чтение xlsx: значения ячеек и картинки по строкам.
 *
 * Готовые библиотеки (exceljs) падают на части реальных файлов — например,
 * на картинках, вставленных LibreOffice или openpyxl, — и не видят картинки
 * «в ячейке» из Excel 365. Нам нужно немного: текст ячеек и какие картинки
 * относятся к какой строке, поэтому разбираем архив сами.
 */

export interface ImageBlob {
  buffer: Buffer;
  ext: string;
  name: string;
}

export interface SheetData {
  name: string;
  /** строка → столбец (с единицы) → текст */
  cells: Map<number, Map<number, string>>;
  /** строка → картинки (в ячейках и поверх них) */
  images: Map<number, ImageBlob[]>;
  maxRow: number;
}

/** Расшифровка XML-сущностей и экранирования Excel вида _x000D_ */
export function decodeXml(text: string) {
  return text
    .replace(/_x([0-9a-fA-F]{4})_/g, (_m, hex: string) =>
      hex.toUpperCase() === '000D'
        ? ''
        : String.fromCharCode(parseInt(hex, 16)),
    )
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) =>
      String.fromCodePoint(parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_m, dec: string) =>
      String.fromCodePoint(Number(dec)),
    )
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** Текст из <t>…</t> внутри строки (с форматированием — из всех кусков) */
function textRuns(xml: string) {
  // Фонетические подсказки (<rPh>) к тексту не относятся
  const clean = xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '');
  return [...clean.matchAll(/<(?:\w+:)?t\b[^>]*>([\s\S]*?)<\/(?:\w+:)?t>/g)]
    .map((m) => decodeXml(m[1]))
    .join('');
}

function columnIndex(ref: string) {
  const letters = ref.match(/^[A-Z]+/)?.[0] ?? 'A';
  return [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
}

function formatNumber(raw: string) {
  const n = Number(raw);
  // В xlsx 2,3 хранится как 2.2999999999999998 — убираем хвост
  return Number.isFinite(n) ? String(Number(n.toPrecision(12))) : raw;
}

/** Атрибуты XML-тега в простой объект */
export function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w:]+)="([^"]*)"/g)) out[m[1]] = m[2];
  return out;
}

function resolveTarget(fromDir: string, target: string) {
  return target.startsWith('/')
    ? target.slice(1)
    : posix.normalize(posix.join(fromDir, target));
}

/**
 * Картинки «в ячейке» (Excel 365: «Поместить в ячейку», а также DISPIMG
 * из WPS). Они хранятся не в рисунках листа, а в отдельных частях архива:
 * ячейка ссылается на rich value, тот — на файл картинки.
 *
 * Возвращает: путь листа (xl/worksheets/sheet1.xml) → номер строки → картинки.
 */
export async function inCellImages(
  zip: JSZip,
): Promise<Map<string, Map<number, ImageBlob[]>>> {
  const result = new Map<string, Map<number, ImageBlob[]>>();
  const read = (path: string) => zip.file(path)?.async('string');

  const loadRels = async (relsPath: string, baseDir: string) => {
    const xml = (await read(relsPath)) ?? '';
    const map = new Map<string, string>();
    for (const m of xml.matchAll(/<Relationship\b[^>]*>/g)) {
      const a = attrs(m[0]);
      if (a.Id && a.Target) map.set(a.Id, resolveTarget(baseDir, a.Target));
    }
    return map;
  };
  const blob = async (path: string): Promise<ImageBlob | null> => {
    const file = zip.file(path);
    if (!file) return null;
    return {
      buffer: await file.async('nodebuffer'),
      ext: extname(path).toLowerCase(),
      name: basename(path),
    };
  };

  // Excel 365: vm → metadata → rich value → richValueRel → media
  const richImages: (string | null)[] = [];
  const richXml = await read('xl/richData/rdrichvalue.xml');
  if (richXml) {
    const structXml =
      (await read('xl/richData/rdrichvaluestructure.xml')) ?? '';
    const structures = [
      ...structXml.matchAll(/<s\b[^>]*>([\s\S]*?)<\/s>/g),
    ].map((s) => [...s[1].matchAll(/<k\b[^>]*>/g)].map((k) => attrs(k[0]).n));
    const relXml = (await read('xl/richData/richValueRel.xml')) ?? '';
    const relIds = [...relXml.matchAll(/<rel\b[^>]*>/g)].map(
      (r) => attrs(r[0])['r:id'],
    );
    const rels = await loadRels(
      'xl/richData/_rels/richValueRel.xml.rels',
      'xl/richData',
    );
    for (const rv of richXml.matchAll(/<rv\b([^>]*)>([\s\S]*?)<\/rv>/g)) {
      const keys = structures[Number(attrs(rv[1]).s ?? 0)] ?? [];
      const values = [...rv[2].matchAll(/<v\b[^>]*>([^<]*)<\/v>/g)].map(
        (v) => v[1],
      );
      const keyIndex = keys.indexOf('_rvRel:LocalImageIdentifier');
      const relIndex = Number(values[keyIndex >= 0 ? keyIndex : 0]);
      const target = rels.get(relIds[relIndex] ?? '');
      richImages.push(target ?? null);
    }
  }
  // vm (с единицы) → индекс rich value
  const vmToRich: number[] = [];
  const metaXml = await read('xl/metadata.xml');
  if (metaXml) {
    const future = metaXml.match(
      /<futureMetadata\b[^>]*name="XLRICHVALUE"[^>]*>([\s\S]*?)<\/futureMetadata>/,
    );
    const rvb = future
      ? [...future[1].matchAll(/<xlrd:rvb\b[^>]*>/g)].map((m) =>
          Number(attrs(m[0]).i),
        )
      : [];
    const valueMeta = metaXml.match(
      /<valueMetadata\b[^>]*>([\s\S]*?)<\/valueMetadata>/,
    );
    if (valueMeta) {
      for (const bk of valueMeta[1].matchAll(/<bk>([\s\S]*?)<\/bk>/g)) {
        const rc = bk[1].match(/<rc\b[^>]*>/);
        const v = rc ? Number(attrs(rc[0]).v) : vmToRich.length;
        vmToRich.push(rvb[v] ?? v);
      }
    }
  }

  // WPS: =DISPIMG("ID_…",1) + xl/cellimages.xml
  const dispImages = new Map<string, string>();
  const cellImagesXml = await read('xl/cellimages.xml');
  if (cellImagesXml) {
    const rels = await loadRels('xl/_rels/cellimages.xml.rels', 'xl');
    for (const pic of cellImagesXml.matchAll(
      /<(?:\w+:)?pic>([\s\S]*?)<\/(?:\w+:)?pic>/g,
    )) {
      const name = pic[1].match(/<(?:\w+:)?cNvPr\b[^>]*>/);
      const embed = pic[1].match(/r:embed="([^"]+)"/);
      const id = name ? attrs(name[0]).name : undefined;
      const target = embed ? rels.get(embed[1]) : undefined;
      if (id && target) dispImages.set(id, target);
    }
  }

  if (!richImages.length && !dispImages.size) return result;

  const sheetPaths = Object.keys(zip.files).filter((p) =>
    /^xl\/worksheets\/sheet\d+\.xml$/.test(p),
  );
  for (const path of sheetPaths) {
    const xml = (await read(path)) ?? '';
    const rows = new Map<number, ImageBlob[]>();
    const add = async (row: number, target: string | null | undefined) => {
      if (!target) return;
      const image = await blob(target);
      if (image) rows.set(row, [...(rows.get(row) ?? []), image]);
    };
    for (const m of xml.matchAll(
      /<(?:\w+:)?c\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?c>/g,
    )) {
      const a = attrs(m[1]);
      const row = Number(a.r?.replace(/^[A-Z]+/, ''));
      if (!row) continue;
      if (a.vm) {
        const vm = Number(a.vm);
        await add(row, richImages[vmToRich[vm - 1] ?? vm - 1]);
      }
      const disp = m[2].match(/DISPIMG\(\s*(?:&quot;|")([^"&]+)/);
      if (disp) await add(row, dispImages.get(disp[1]));
    }
    if (rows.size) result.set(path, rows);
  }
  return result;
}

/** Имя листа → путь его XML в архиве */
export async function sheetPathsByName(zip: JSZip) {
  const workbook = (await zip.file('xl/workbook.xml')?.async('string')) ?? '';
  const relsXml =
    (await zip.file('xl/_rels/workbook.xml.rels')?.async('string')) ?? '';
  const rels = new Map<string, string>();
  for (const m of relsXml.matchAll(/<Relationship\b[^>]*>/g)) {
    const a = attrs(m[0]);
    rels.set(a.Id, resolveTarget('xl', a.Target));
  }
  const map = new Map<string, string>();
  for (const m of workbook.matchAll(/<(?:\w+:)?sheet\b[^>]*>/g)) {
    const a = attrs(m[0]);
    const target = rels.get(a['r:id']);
    if (a.name && target) {
      map.set(a.name.replace(/&amp;/g, '&').replace(/&quot;/g, '"'), target);
    }
  }
  return map;
}

async function loadRelsMap(zip: JSZip, relsPath: string, baseDir: string) {
  const xml = (await zip.file(relsPath)?.async('string')) ?? '';
  const map = new Map<string, { target: string; type: string }>();
  for (const m of xml.matchAll(/<Relationship\b[^>]*>/g)) {
    const a = attrs(m[0]);
    if (a.Id && a.Target && a.TargetMode !== 'External') {
      map.set(a.Id, {
        target: resolveTarget(baseDir, a.Target),
        type: a.Type ?? '',
      });
    }
  }
  return map;
}

/** Плавающие картинки листа: строка левого верхнего угла → картинки */
async function floatingImages(zip: JSZip, sheetPath: string) {
  const result = new Map<number, ImageBlob[]>();
  const dir = posix.dirname(sheetPath);
  const sheetRels = await loadRelsMap(
    zip,
    `${dir}/_rels/${posix.basename(sheetPath)}.rels`,
    dir,
  );
  for (const rel of sheetRels.values()) {
    if (!/\/drawing$/.test(rel.type)) continue;
    const drawing = (await zip.file(rel.target)?.async('string')) ?? '';
    const drawingDir = posix.dirname(rel.target);
    const media = await loadRelsMap(
      zip,
      `${drawingDir}/_rels/${posix.basename(rel.target)}.rels`,
      drawingDir,
    );
    for (const anchor of drawing.matchAll(
      /<(?:\w+:)?(twoCellAnchor|oneCellAnchor)\b[\s\S]*?<\/(?:\w+:)?\1>/g,
    )) {
      const row = anchor[0].match(
        /<(?:\w+:)?from>[\s\S]*?<(?:\w+:)?row>(\d+)<\/(?:\w+:)?row>/,
      );
      const embed = anchor[0].match(
        /<(?:\w+:)?blip\b[^>]*?(?:\w+:)?embed="([^"]+)"/,
      );
      if (!row || !embed) continue;
      const target = media.get(embed[1])?.target;
      const file = target ? zip.file(target) : null;
      if (!target || !file) continue;
      const r = Number(row[1]) + 1;
      result.set(r, [
        ...(result.get(r) ?? []),
        {
          buffer: await file.async('nodebuffer'),
          ext: extname(target).toLowerCase(),
          name: basename(target),
        },
      ]);
    }
  }
  return result;
}

export async function readXlsx(zip: JSZip): Promise<SheetData[]> {
  const sharedXml =
    (await zip.file('xl/sharedStrings.xml')?.async('string')) ?? '';
  const shared = [
    ...sharedXml.matchAll(/<(?:\w+:)?si\b[^>]*>([\s\S]*?)<\/(?:\w+:)?si>/g),
  ].map((m) => textRuns(m[1]));
  const cellImageMap = await inCellImages(zip);
  const sheets: SheetData[] = [];

  for (const [name, path] of await sheetPathsByName(zip)) {
    const xml = (await zip.file(path)?.async('string')) ?? '';
    const cells = new Map<number, Map<number, string>>();
    let maxRow = 0;
    for (const m of xml.matchAll(
      /<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g,
    )) {
      const a = attrs(m[1]);
      if (!a.r) continue;
      const row = Number(a.r.replace(/^[A-Z]+/, ''));
      const inner = m[2] ?? '';
      const v = inner.match(/<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/)?.[1];
      let text = '';
      if (a.t === 's') text = shared[Number(v)] ?? '';
      else if (a.t === 'inlineStr') text = textRuns(inner);
      else if (a.t === 'str') text = decodeXml(v ?? '');
      else if (a.t === 'b') text = v === '1' ? 'да' : 'нет';
      else if (a.t === 'e') text = '';
      else if (v !== undefined) text = formatNumber(v);
      if (!text) continue;
      maxRow = Math.max(maxRow, row);
      const rowCells = cells.get(row) ?? new Map<number, string>();
      rowCells.set(columnIndex(a.r), text);
      cells.set(row, rowCells);
    }

    const images = new Map<number, ImageBlob[]>();
    const add = (source: Map<number, ImageBlob[]> | undefined) => {
      for (const [row, list] of source ?? []) {
        images.set(row, [...(images.get(row) ?? []), ...list]);
        maxRow = Math.max(maxRow, row);
      }
    };
    add(cellImageMap.get(path));
    add(await floatingImages(zip, path));
    sheets.push({ name, cells, images, maxRow });
  }
  return sheets;
}
