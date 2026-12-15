import { BadRequestException } from '@nestjs/common';
import * as JSZip from 'jszip';

const MB = 1024 * 1024;
const budgets = new WeakMap<JSZip, { left: number }>();

export async function archive(buffer: Buffer, parent?: JSZip) {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new BadRequestException(
      'Нужен корректный файл .xlsx или ZIP с таблицей',
    );
  }
  if (Object.keys(zip.files).length > 10000) {
    throw new BadRequestException('Слишком много файлов в архиве');
  }
  budgets.set(zip, budgets.get(parent) ?? { left: 180 * MB });
  return zip;
}

// Контролируем фактический объём по мере чтения, включая вложенную
// таблицу и повторные ссылки на одни и те же файлы.
export function readEntry(
  zip: JSZip,
  entry: JSZip.JSZipObject,
  limit = 24 * MB,
) {
  const budget = budgets.get(zip) ?? { left: 180 * MB };
  budgets.set(zip, budget);
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const stream = entry.nodeStream('nodebuffer');
    stream.on('data', (chunk: Buffer) => {
      size += chunk.length;
      budget.left -= chunk.length;
      if (size > limit || budget.left < 0) {
        stream.pause();
        reject(
          new BadRequestException(
            'Превышен лимит распаковки. Разделите импорт на несколько файлов.',
          ),
        );
        return;
      }
      chunks.push(chunk);
    });
    stream.on('end', () => resolve(Buffer.concat(chunks, size)));
    stream.on('error', () =>
      reject(new BadRequestException('Не удалось прочитать содержимое архива')),
    );
  });
}

export async function readXml(zip: JSZip, path: string) {
  const file = zip.file(path);
  return file ? (await readEntry(zip, file)).toString('utf8') : '';
}
