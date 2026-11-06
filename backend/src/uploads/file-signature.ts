/**
 * Проверка содержимого файла по первым байтам («магическим числам»).
 *
 * Расширение пользователь выбирает сам, поэтому одного расширения мало:
 * переименованный exe или html станет «картинкой». Тип при выдаче мы и так
 * ставим по расширению (вместе с nosniff), а эта проверка не пускает на диск
 * файлы, содержимое которых не похоже на заявленный формат.
 */

/** Сколько байт читать с начала файла: pdf может начинаться не с первого байта */
export const SIGNATURE_BYTES = 1024;

const startsWith = (head: Buffer, bytes: number[], offset = 0) =>
  head.length >= offset + bytes.length &&
  bytes.every((byte, i) => head[offset + i] === byte);

const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

const ZIP = [0x50, 0x4b, 0x03, 0x04];
/** Старые форматы Office (doc, xls, ppt) — составной документ OLE */
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

/** Контейнер ISO (mp4, mov, m4a): на 4-м байте имя первого блока */
const ISO_ATOMS = ['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip', 'pnot'];
const isoMedia = (head: Buffer) =>
  ISO_ATOMS.some((atom) => startsWith(head, ascii(atom), 4));

const riff = (head: Buffer, kind: string) =>
  startsWith(head, ascii('RIFF')) && startsWith(head, ascii(kind), 8);

const CHECKS: Record<string, (head: Buffer) => boolean> = {
  '.pdf': (head) => head.includes('%PDF-'),
  '.png': (head) =>
    startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  '.jpg': (head) => startsWith(head, [0xff, 0xd8, 0xff]),
  '.jpeg': (head) => startsWith(head, [0xff, 0xd8, 0xff]),
  '.gif': (head) =>
    startsWith(head, ascii('GIF87a')) || startsWith(head, ascii('GIF89a')),
  '.webp': (head) => riff(head, 'WEBP'),
  '.wav': (head) => riff(head, 'WAVE'),
  '.mp3': (head) =>
    startsWith(head, ascii('ID3')) ||
    (head.length >= 2 && head[0] === 0xff && (head[1] & 0xe0) === 0xe0),
  '.m4a': isoMedia,
  '.mp4': isoMedia,
  '.mov': isoMedia,
  '.m4v': isoMedia,
  '.webm': (head) => startsWith(head, [0x1a, 0x45, 0xdf, 0xa3]),
  '.docx': (head) => startsWith(head, ZIP),
  '.pptx': (head) => startsWith(head, ZIP),
  '.xlsx': (head) => startsWith(head, ZIP),
  '.odt': (head) => startsWith(head, ZIP),
  '.ods': (head) => startsWith(head, ZIP),
  '.doc': (head) => startsWith(head, OLE),
  '.ppt': (head) => startsWith(head, OLE),
  '.xls': (head) => startsWith(head, OLE),
};

/**
 * Похоже ли содержимое на формат расширения. Текстовые форматы (txt, csv)
 * сигнатуры не имеют — их пропускаем: отдаются они как text/plain.
 */
export function matchesSignature(ext: string, head: Buffer): boolean {
  const check = CHECKS[ext.toLowerCase()];
  return check ? check(head) : true;
}
