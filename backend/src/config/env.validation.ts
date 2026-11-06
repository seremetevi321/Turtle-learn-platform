import { Logger } from '@nestjs/common';

/**
 * Проверка переменных окружения при старте.
 *
 * Раньше без JWT_REFRESH_SECRET приложение спокойно запускалось, а падал
 * каждый вход — с 500 и без объяснений. Теперь обязательные переменные
 * проверяются до того, как поднимется хоть один модуль.
 *
 * Слабые секреты (как в .env.example) в разработке дают предупреждение,
 * в production — отказ стартовать: так локальный запуск не ломается,
 * а в прод заглушка не уедет.
 */

const REQUIRED = ['DATABASE_URL', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];
const MIN_SECRET_LENGTH = 32;

export function validateEnv(config: Record<string, unknown>) {
  const logger = new Logger('Config');
  const isProd = config.NODE_ENV === 'production';

  const missing = REQUIRED.filter(
    (key) => typeof config[key] !== 'string' || !(config[key] as string).trim(),
  );
  if (missing.length) {
    throw new Error(
      `Не заданы переменные окружения: ${missing.join(', ')}. ` +
        'Скопируйте backend/.env.example в backend/.env и заполните их.',
    );
  }

  const access = config.JWT_ACCESS_SECRET as string;
  const refresh = config.JWT_REFRESH_SECRET as string;

  // Одинаковые секреты позволили бы предъявить access-токен вместо refresh
  if (access === refresh) {
    throw new Error(
      'JWT_ACCESS_SECRET и JWT_REFRESH_SECRET должны различаться',
    );
  }

  const weak = [
    ['JWT_ACCESS_SECRET', access],
    ['JWT_REFRESH_SECRET', refresh],
  ].filter(
    ([, value]) =>
      value.length < MIN_SECRET_LENGTH || value.startsWith('change-me'),
  );
  if (weak.length) {
    const message =
      `Слабые секреты: ${weak.map(([key]) => key).join(', ')} ` +
      `(нужно не меньше ${MIN_SECRET_LENGTH} случайных символов). ` +
      "Сгенерировать: node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\"";
    if (isProd) throw new Error(message);
    logger.warn(`${message}. В разработке это допустимо, в production — нет.`);
  }

  const port = Number(config.PORT ?? 4000);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(
      `PORT должен быть числом от 1 до 65535, сейчас: ${config.PORT}`,
    );
  }

  return config;
}
