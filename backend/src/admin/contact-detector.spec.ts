import { detectContacts } from './contact-detector';

const kinds = (text: string) => detectContacts(text).map((h) => h.kind);

describe('сигналы о контактах мимо платформы', () => {
  it('телефоны в разной записи', () => {
    expect(kinds('звони +7 (912) 345-67-89')).toContain('phone');
    expect(kinds('мой 89123456789')).toContain('phone');
    expect(kinds('8 912 345 67 89')).toContain('phone');
  });

  it('мессенджеры, ники, карты, фразы', () => {
    expect(kinds('пиши t.me/ivanov')).toContain('messenger');
    expect(kinds('мой ник @ivan_teacher')).toContain('username');
    expect(kinds('карта 2202 2000 1234 5678')).toContain('card');
    expect(kinds('давай заниматься напрямую')).toContain('phrase');
    expect(kinds('переведи мне на карту')).toContain('phrase');
    expect(kinds('напиши в телегу')).toContain('phrase');
    expect(kinds('оплата наличными')).toContain('phrase');
    expect(kinds('напиши в тг')).toContain('phrase');
    expect(kinds('можно по сбп')).toContain('phrase');
  });

  it('обычная учебная переписка не срабатывает', () => {
    expect(kinds('Задание 13: ответ 0,5, проверь решение')).toEqual([]);
    expect(kinds('Занятие перенесём на 18:30, ок?')).toEqual([]);
    expect(kinds('В задаче 2 скорость 120 км/ч, время 2,5 часа')).toEqual([]);
    expect(kinds('Ответ: 1234')).toEqual([]);
    expect(kinds('')).toEqual([]);
    expect(kinds('Повторим вектор и вкладку с теорией')).toEqual([]);
    expect(kinds('переведите дробь в десятичную')).toEqual([]);
  });
});
