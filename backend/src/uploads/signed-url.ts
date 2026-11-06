import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Подписанные ссылки на загруженные файлы.
 *
 * Раньше /uploads раздавался статикой: фото решения ребёнка открывалось у
 * любого, у кого есть ссылка, без входа и навсегда — даже после того как
 * ученик ушёл от преподавателя. Ссылки утекают через пересылки, историю
 * браузера и заголовок Referer.
 *
 * Теперь в базе хранится чистый путь `/uploads/<имя>`, а наружу он уходит
 * только с подписью и сроком годности: `/uploads/<имя>?exp=…&sig=…`.
 * Подпись ставит глобальный перехватчик на каждый ответ API, поэтому ссылку
 * получает лишь тот, кому сервер и так показал эту запись.
 *
 * Обычный <a href> или <img src> не умеет слать заголовок Authorization,
 * поэтому проверка доступа сделана подписью в адресе, а не токеном.
 */

/** Сколько живёт ссылка. Страницу, открытую дольше, придётся обновить. */
export const SIGNED_URL_TTL_SECONDS = 12 * 60 * 60;

/** Имя файла, которое генерирует сервер: метка времени, uuid, расширение */
export const UPLOAD_NAME_RE = /^[A-Za-z0-9-]+\.[a-z0-9]{2,5}$/;

/** Путь к файлу в том виде, как он лежит в базе (без подписи) */
const UPLOAD_PATH_RE = /^\/uploads\/([A-Za-z0-9-]+\.[a-z0-9]{2,5})(\?.*)?$/;

function secret(): string {
  // Отдельный ключ необязателен: выводим его из секрета access-токенов,
  // добавляя контекст, чтобы подпись файла нельзя было выдать за что-то ещё
  return `uploads:${process.env.JWT_ACCESS_SECRET ?? ''}`;
}

function signature(name: string, exp: number) {
  return createHmac('sha256', secret())
    .update(`${name}:${exp}`)
    .digest('base64url');
}

/** `/uploads/x.pdf` → `/uploads/x.pdf?exp=…&sig=…`. Чужие строки не трогает. */
export function signUploadUrl(value: string, now = Date.now()): string {
  const match = UPLOAD_PATH_RE.exec(value);
  if (!match) return value;
  const name = match[1];
  // Округляем срок до часа: одинаковые ссылки в одном ответе и меньше
  // «дрожания» адресов между запросами — браузер лучше кэширует картинки
  const hour = 60 * 60;
  const exp = Math.ceil((now / 1000 + SIGNED_URL_TTL_SECONDS) / hour) * hour;
  return `/uploads/${name}?exp=${exp}&sig=${signature(name, exp)}`;
}

/** Обратное: клиент прислал подписанную ссылку — в базу кладём чистый путь */
export function stripUploadSignature(value: string): string {
  const match = UPLOAD_PATH_RE.exec(value);
  return match ? `/uploads/${match[1]}` : value;
}

export function verifyUploadSignature(
  name: string,
  exp: string | undefined,
  sig: string | undefined,
  now = Date.now(),
): boolean {
  if (!UPLOAD_NAME_RE.test(name) || !exp || !sig) return false;
  const expNumber = Number(exp);
  if (!Number.isInteger(expNumber) || expNumber * 1000 < now) return false;

  const expected = Buffer.from(signature(name, expNumber));
  const given = Buffer.from(sig);
  // Сравнение за постоянное время — чтобы подпись нельзя было подобрать по таймингу
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/**
 * Поля, в которых живут файлы. Подписываются ТОЛЬКО они: если подписывать
 * любую строку вида /uploads/…, пользователь мог бы вписать имя чужого файла
 * в своё имя или название цели и получить к нему свежую ссылку.
 */
export const FILE_FIELDS = new Set([
  'url', // ответ на загрузку файла
  'fileUrl',
  'attachmentUrl',
  'attachments',
  'submissionFiles',
  'videoUrl',
  'avatarUrl',
  'images', // картинки к заданиям банка
  'photoUrl', // фото на витрине главной
]);

/**
 * Обход ответа: применить map к строкам в полях с файлами на любой глубине.
 * Даты и прочие объекты-не-литералы пропускаем — их не нужно разбирать.
 */
export function deepMapUploadUrls(
  value: unknown,
  map: (s: string) => string,
  inFileField = false,
): unknown {
  if (typeof value === 'string') return inFileField ? map(value) : value;
  if (Array.isArray(value)) {
    return value.map((item) => deepMapUploadUrls(item, map, inFileField));
  }
  if (
    value &&
    typeof value === 'object' &&
    Object.getPrototypeOf(value) === Object.prototype
  ) {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      out[key] = deepMapUploadUrls(item, map, FILE_FIELDS.has(key));
    }
    return out;
  }
  return value;
}
