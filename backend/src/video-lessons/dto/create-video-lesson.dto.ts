import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { LIMITS } from '../../common/validation';

/**
 * Видео — либо файл, загруженный на платформу, либо внешняя ссылка по
 * http(s). Любая другая строка (data:, javascript:) отклоняется.
 */
const VIDEO_URL =
  /^(\/uploads\/[A-Za-z0-9-]+\.[a-z0-9]{2,5}|https?:\/\/[^\s]+)$/;

export class CreateVideoLessonDto {
  @IsString()
  @MinLength(1)
  @MaxLength(LIMITS.title)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(LIMITS.description)
  description?: string;

  @IsString()
  @MaxLength(1000)
  @Matches(VIDEO_URL, {
    message: 'Укажите ссылку на видео (https://…) или загрузите файл',
  })
  videoUrl: string;

  // ALL — видно всем ученикам этого учителя; иначе передаётся конкретный studentId
  @IsOptional()
  @IsString()
  @MaxLength(40)
  visibility?: string;
}
