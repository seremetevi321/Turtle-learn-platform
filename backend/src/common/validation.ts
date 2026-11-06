/**
 * Общие правила валидации входящих данных.
 *
 * Лимиты длины — не про экономию места в базе: строка в 100 КБ в заголовке
 * ДЗ ломает интерфейс у обеих сторон. Поэтому у каждого текстового поля
 * есть разумный потолок.
 */

/**
 * Внешние ссылки (созвон, видео): только http/https и обязательно с
 * протоколом. Иначе в кнопку «Войти в занятие» можно было подложить
 * `data:` или `javascript:` адрес.
 */
export const EXTERNAL_URL = {
  protocols: ['http', 'https'],
  require_protocol: true,
  require_tld: true,
};

/**
 * Вложения — только файлы, загруженные через наш /uploads. Подпись (?exp&sig)
 * к этому моменту уже срезана перехватчиком SignedUploadsInterceptor.
 */
export const UPLOAD_PATH = /^\/uploads\/[A-Za-z0-9-]+\.[a-z0-9]{2,5}$/;
export const UPLOAD_PATH_MESSAGE =
  'Вложение должно быть файлом, загруженным на платформу';

export const LIMITS = {
  title: 200,
  subject: 80,
  description: 5000,
  answer: 10000,
  feedback: 3000,
  note: 3000,
  shortText: 120,
  attachments: 10,
} as const;

/** Картинка, загруженная на платформу: фото профиля, фото на витрине */
export const IMAGE_UPLOAD_PATH = /^\/uploads\/[A-Za-z0-9-]+\.(png|jpe?g|webp)$/;
export const IMAGE_UPLOAD_MESSAGE =
  'Нужна картинка PNG, JPG или WEBP, загруженная на платформу';

/** Обрезать пробелы по краям строки (для @Transform) */
export const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
