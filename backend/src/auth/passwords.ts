import * as bcrypt from 'bcrypt';
import { randomInt } from 'crypto';

/** Цена bcrypt: ~250 мс на хэш — медленно для перебора, терпимо для входа */
export const SALT_ROUNDS = 12;

export function hashPassword(password: string) {
  return bcrypt.hash(password, SALT_ROUNDS);
}

export function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

/** Без похожих символов (0/O, 1/l/I) — временный пароль диктуют голосом */
const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Временный пароль для сброса руководителем: 12 символов из 55 — около
 * 69 бит. Генератор криптографический: Math.random для паролей не годится.
 */
export function temporaryPassword(length = 12) {
  return Array.from(
    { length },
    () => ALPHABET[randomInt(ALPHABET.length)],
  ).join('');
}
