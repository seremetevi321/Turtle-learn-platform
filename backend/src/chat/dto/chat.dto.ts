import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { UPLOAD_PATH, UPLOAD_PATH_MESSAGE } from '../../common/validation';
import { stripUploadSignature } from '../../uploads/signed-url';

/** Название из одних пробелов иначе прошло бы MinLength и сохранилось пустым */
const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
import { MAX_GROUP_MEMBERS } from '../conversations.service';

export class JoinConversationDto {
  @IsString()
  @MaxLength(40)
  conversationId: string;
}

/**
 * Сообщение через сокет. Раньше тело описывалось интерфейсом, и глобальный
 * ValidationPipe его пропускал: текстом мог быть объект или строка в мегабайт,
 * а вложением — любая внешняя ссылка.
 */
export class SendMessageDto {
  @IsString()
  @MaxLength(40)
  conversationId: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  text?: string;

  /**
   * Только файл, загруженный на платформу. Клиент присылает ссылку с
   * подписью (?exp&sig) — её срезаем до проверки, в базу идёт чистый путь.
   */
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? stripUploadSignature(value) : value,
  )
  @IsString()
  @Matches(UPLOAD_PATH, { message: UPLOAD_PATH_MESSAGE })
  attachmentUrl?: string;
}

export class CreateGroupDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  title: string;

  /** Ученики — через id их связей с преподавателем, а не через id профилей */
  @IsArray()
  @ArrayMinSize(1, { message: 'Добавьте в группу хотя бы одного ученика' })
  @ArrayMaxSize(MAX_GROUP_MEMBERS - 1)
  @IsString({ each: true })
  linkIds: string[];
}

export class RenameGroupDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  title: string;
}

export class AddMembersDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_GROUP_MEMBERS - 1)
  @IsString({ each: true })
  linkIds: string[];
}
