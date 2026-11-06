import { matchesSignature } from './file-signature';

const bytes = (...b: number[]) => Buffer.from(b);
const text = (t: string) => Buffer.from(t, 'latin1');

describe('matchesSignature', () => {
  it('узнаёт настоящие форматы', () => {
    expect(
      matchesSignature(
        '.png',
        bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0),
      ),
    ).toBe(true);
    expect(matchesSignature('.JPG', bytes(0xff, 0xd8, 0xff, 0xe1))).toBe(true);
    expect(matchesSignature('.gif', text('GIF89a....'))).toBe(true);
    expect(matchesSignature('.webp', text('RIFF\0\0\0\0WEBPVP8 '))).toBe(true);
    expect(matchesSignature('.wav', text('RIFF\0\0\0\0WAVEfmt '))).toBe(true);
    expect(matchesSignature('.pdf', text('\n\n%PDF-1.7'))).toBe(true);
    expect(matchesSignature('.docx', bytes(0x50, 0x4b, 0x03, 0x04, 20))).toBe(
      true,
    );
    expect(
      matchesSignature(
        '.xls',
        bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1),
      ),
    ).toBe(true);
    expect(matchesSignature('.mp4', text('\0\0\0\x20ftypisom'))).toBe(true);
    expect(matchesSignature('.mov', text('\0\0\0\x08wide'))).toBe(true);
    expect(matchesSignature('.mp3', text('ID3\x04'))).toBe(true);
    expect(matchesSignature('.mp3', bytes(0xff, 0xfb, 0x90))).toBe(true);
    expect(matchesSignature('.webm', bytes(0x1a, 0x45, 0xdf, 0xa3))).toBe(true);
  });

  it('не пускает подмену и пустые файлы', () => {
    expect(matchesSignature('.png', text('<html><script>'))).toBe(false);
    expect(matchesSignature('.jpg', bytes(0x89, 0x50, 0x4e, 0x47))).toBe(false);
    expect(matchesSignature('.pdf', text('MZ\x90\0'))).toBe(false);
    expect(matchesSignature('.webp', text('RIFF\0\0\0\0WAVE'))).toBe(false);
    expect(matchesSignature('.docx', Buffer.alloc(0))).toBe(false);
  });

  it('текстовые форматы пропускает без проверки', () => {
    expect(matchesSignature('.txt', text('любой текст'))).toBe(true);
    expect(matchesSignature('.csv', Buffer.alloc(0))).toBe(true);
  });
});
