import { IsByteLength, IsString, MaxLength, MinLength } from 'class-validator';

export class ChangePasswordDto {
  @IsString()
  @MaxLength(72)
  currentPassword: string;

  @IsString()
  @MinLength(8, { message: 'Новый пароль — не короче 8 символов' })
  // bcrypt молча обрезает всё после 72 байт: длиннее — ложное чувство защиты
  @IsByteLength(0, 72, {
    message: 'Новый пароль превышает 72 байта. Сократите его.',
  })
  newPassword: string;
}
