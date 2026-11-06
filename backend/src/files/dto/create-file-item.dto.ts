import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  LIMITS,
  UPLOAD_PATH,
  UPLOAD_PATH_MESSAGE,
} from '../../common/validation';

export class CreateFileItemDto {
  @IsString()
  linkId: string;

  @IsString()
  @MinLength(1)
  @MaxLength(LIMITS.title)
  title: string;

  /** Только файл, загруженный на платформу — не произвольная внешняя ссылка */
  @Matches(UPLOAD_PATH, { message: UPLOAD_PATH_MESSAGE })
  fileUrl: string;

  /** Папка внутри библиотеки пары. Пусто — файл лежит в корне. */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  folder?: string;
}
