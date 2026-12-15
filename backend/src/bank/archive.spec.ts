import * as JSZip from 'jszip';
import { archive, readEntry } from './archive';
import { BadRequestException } from '@nestjs/common';

it('лимит чтения фактического размера файла, допустимое значение включительно', async () => {
  const source = new JSZip();
  source.file('table', '123456789');
  const zip = await archive(
    await source.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }),
  );
  await expect(readEntry(zip, zip.file('table')!, 8)).rejects.toThrow(
    BadRequestException,
  );
  expect((await readEntry(zip, zip.file('table')!, 9)).toString()).toBe(
    '123456789',
  );
});

it('нечитаемый архив возвращает ошибку 400', async () => {
  await expect(archive(Buffer.from('not a workbook'))).rejects.toThrow(
    BadRequestException,
  );
});
