import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  IMAGE_UPLOAD_MESSAGE,
  IMAGE_UPLOAD_PATH,
  trimString,
} from '../../common/validation';

export class UpdateStudentProfileDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(2, { message: 'Укажите имя' })
  @MaxLength(80)
  fullName?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(40)
  grade?: string;

  /** Фото профиля; null — убрать фото */
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @Matches(IMAGE_UPLOAD_PATH, { message: IMAGE_UPLOAD_MESSAGE })
  avatarUrl?: string | null;
}
