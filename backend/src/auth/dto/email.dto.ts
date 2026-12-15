import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsByteLength,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { normalizeEmail } from './register.dto';

export class ForgotPasswordDto {
  @Transform(normalizeEmail)
  @IsEmail({}, { message: 'Некорректный email' })
  @MaxLength(254)
  email: string;
}

export class EmailTokenDto {
  @IsString()
  @MinLength(20)
  @MaxLength(100)
  token: string;
}

export class ResetPasswordDto extends EmailTokenDto {
  @IsString()
  @MinLength(8, { message: 'Пароль — не короче 8 символов' })
  // bcrypt молча обрезает всё после 72 байт: длиннее — ложное чувство защиты
  @IsByteLength(0, 72, { message: 'Пароль превышает 72 байта. Сократите его.' })
  newPassword: string;
}
