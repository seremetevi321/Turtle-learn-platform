import { isNewer, sanitizeElement, type BoardElement } from './board-elements';

const el = (over: Partial<BoardElement> = {}): BoardElement => ({
  id: 'a',
  type: 'freedraw',
  version: 2,
  versionNonce: 50,
  ...over,
});

describe('элементы доски', () => {
  it('отбрасывает мусор и встраиваемые страницы', () => {
    expect(sanitizeElement(null)).toBeNull();
    expect(sanitizeElement('x')).toBeNull();
    expect(sanitizeElement({ id: 'a', type: 'rectangle' })).toBeNull();
    expect(sanitizeElement(el({ type: 'embeddable' }))).toBeNull();
    expect(sanitizeElement(el({ id: 'x'.repeat(65) }))).toBeNull();
    expect(sanitizeElement(el())).toMatchObject({ id: 'a' });
  });

  it('вырезает опасные ссылки, оставляет http(s)', () => {
    expect(
      sanitizeElement(el({ link: 'javascript:alert(1)' }))?.link,
    ).toBeNull();
    expect(sanitizeElement(el({ link: 'data:text/html,x' }))?.link).toBeNull();
    expect(sanitizeElement(el({ link: 'https://fipi.ru' }))?.link).toBe(
      'https://fipi.ru',
    );
  });

  it('новее — большая версия, при равной — меньший versionNonce', () => {
    expect(isNewer(el({ version: 3 }), el({ version: 2 }))).toBe(true);
    expect(isNewer(el({ version: 1 }), el({ version: 2 }))).toBe(false);
    expect(isNewer(el({ versionNonce: 10 }), el({ versionNonce: 50 }))).toBe(
      true,
    );
    expect(isNewer(el({ versionNonce: 90 }), el({ versionNonce: 50 }))).toBe(
      false,
    );
    expect(isNewer(el(), undefined)).toBe(true);
  });
});
