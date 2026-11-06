import { randomUUID } from 'crypto';
import { existsSync, mkdirSync } from 'fs';
import { writeFile } from 'fs/promises';
import { join, resolve } from 'path';
import { PrismaService } from '../prisma/prisma.service';
import { matchesSignature } from './file-signature';

export const UPLOAD_DIR = resolve(process.cwd(), 'uploads');

/**
 * Разрешённые типы и их MIME. Тип ответа выставляем сами по расширению,
 * а не доверяем тому, что прислал браузер: вместе с nosniff (helmet) это не
 * даёт выдать загруженный «pdf» за страницу со скриптом.
 */
export const ALLOWED: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx':
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx':
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.m4v': 'video/x-m4v',
  // Файлы к заданиям по информатике: данные для обработки
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.ods': 'application/vnd.oasis.opendocument.spreadsheet',
  '.odt': 'application/vnd.oasis.opendocument.text',
};

/**
 * Сохранить файл, полученный не через форму загрузки (картинки из
 * импортируемой таблицы), так же, как обычную загрузку: имя придумывает
 * сервер, владелец записывается в Upload — иначе такой файл потом нельзя
 * было бы прикрепить при редактировании задания.
 */
export async function saveUploadBuffer(
  prisma: PrismaService,
  userId: string,
  buffer: Buffer,
  ext: string,
  originalName: string,
): Promise<string> {
  const normalized = ext.startsWith('.')
    ? ext.toLowerCase()
    : `.${ext.toLowerCase()}`;
  if (!ALLOWED[normalized]) {
    throw new Error(`Тип файла ${normalized} не поддерживается`);
  }
  if (!matchesSignature(normalized, buffer)) {
    throw new Error(`Содержимое «${originalName}» не похоже на ${normalized}`);
  }
  if (!existsSync(UPLOAD_DIR)) mkdirSync(UPLOAD_DIR, { recursive: true });
  const name = `${Date.now()}-${randomUUID()}${normalized}`;
  await writeFile(join(UPLOAD_DIR, name), buffer);
  await prisma.upload.create({
    data: {
      name,
      uploaderUserId: userId,
      originalName: originalName.slice(0, 255),
      size: buffer.length,
    },
  });
  return `/uploads/${name}`;
}
