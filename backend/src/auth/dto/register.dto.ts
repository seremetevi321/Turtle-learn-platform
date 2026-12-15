import { Transform } from 'class-transformer';
import {
  Equals,
  IsEmail,
  IsIn,
  IsByteLength,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Role } from '@prisma/client';

/** Email без пробелов и в нижнем регистре: A@x.ru и a@x.ru — один человек */
export const normalizeEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class RegisterDto {
  @Transform(normalizeEmail)
  @IsEmail({}, { message: 'Некорректный email' })
  @MaxLength(254)
  email: string;

  @IsString()
  @MinLength(8, { message: 'Пароль — не короче 8 символов' })
  // bcrypt молча обрезает всё после 72 байт: длиннее — ложное чувство защиты
  @IsByteLength(0, 72, { message: 'Пароль превышает 72 байта. Сократите его.' })
  password: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2, { message: 'Укажите имя' })
  @MaxLength(80)
  fullName: string;

  // Родительские и админские аккаунты самостоятельно не регистрируются
  @IsIn([Role.TEACHER, Role.STUDENT], {
    message: 'role должна быть TEACHER или STUDENT',
  })
  role: Role;

  /** Согласие на обработку персональных данных (152-ФЗ) — без него нельзя */
  @Equals(true, {
    message: 'Нужно согласие на обработку персональных данных',
  })
  consent: boolean;
}
