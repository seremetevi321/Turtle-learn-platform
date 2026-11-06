/**
 * Признаки того, что в чате договариваются общаться или платить мимо
 * платформы: телефон, ник в мессенджере, ссылка на мессенджер, номер
 * карты, характерные фразы. Это подсказка руководителю, а не приговор:
 * «скинь номер задачи» тоже совпадёт, поэтому показывается цитата.
 */
export type ContactKind =
  'phone' | 'messenger' | 'username' | 'card' | 'phrase';

const RULES: { kind: ContactKind; label: string; re: RegExp }[] = [
  {
    kind: 'phone',
    label: 'номер телефона',
    re: /(?:\+7|(?<!\d)8)[\s\-(]*\d{3}[\s\-)]*\d{3}[\s-]*\d{2}[\s-]*\d{2}(?!\d)/,
  },
  {
    kind: 'card',
    label: 'номер карты',
    re: /(?<!\d)(?:\d{4}[\s-]?){3}\d{4}(?!\d)/,
  },
  {
    kind: 'messenger',
    label: 'ссылка на мессенджер или соцсеть',
    re: /(?:t\.me|telegram\.(?:me|org)|wa\.me|api\.whatsapp|chat\.whatsapp|vk\.(?:com|me|ru)|instagram\.com|max\.ru|ok\.ru)\b/i,
  },
  {
    kind: 'username',
    label: 'ник в мессенджере',
    re: /(?:^|[\s(,:])@[a-z][a-z0-9_]{3,31}\b/i,
  },
  {
    kind: 'phrase',
    label: 'договорённость мимо платформы',
    // \b в JS работает только с латиницей, поэтому конец русского слова —
    // явная проверка, что дальше не буква
    re: new RegExp(
      [
        'напрям(?:ую|ик)',
        'без (?:платформ|сайта|посредник)',
        'мимо (?:платформ|сайта|кассы|центра)',
        'в обход',
        // «переведите дробь в десятичную» — обычная математика, поэтому только про деньги
        'перевед(?:и|ите|у) (?:мне|деньги|оплат|сумм)',
        'перевод(?:ом)? на карт',
        'на карт(?:у|очку)(?![а-яёa-z0-9])',
        'сбп(?![а-яёa-z0-9])',
        'сбер(?:банк)?',
        'тинькофф',
        'т-банк',
        'скинь(?:те)? (?:свой |ваш )?(?:номер|телефон|контакт)',
        '(?:дай|дайте|напиши|напишите) (?:свой |ваш )?(?:номер|телефон)',
        '(?:^|[^а-яё])(?:тг|вк)(?![а-яёa-z0-9])',
        'телег|телеграм|ватсап|вотсап|whatsapp',
        'наличн',
      ].join('|'),
      'i',
    ),
  },
];

export interface ContactHit {
  kind: ContactKind;
  label: string;
  match: string;
}

export function detectContacts(text: string | null | undefined): ContactHit[] {
  if (!text) return [];
  const hits: ContactHit[] = [];
  for (const rule of RULES) {
    const m = text.match(rule.re);
    if (m)
      hits.push({ kind: rule.kind, label: rule.label, match: m[0].trim() });
  }
  return hits;
}
