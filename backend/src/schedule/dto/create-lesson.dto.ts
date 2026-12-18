import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  EXTERNAL_URL,
  LIMITS,
  UPLOAD_PATH,
  UPLOAD_PATH_MESSAGE,
} from '../../common/validation';

export class CancelLessonDto {
  @IsOptional()
  @IsDateString({ strict: true })
  previousStart?: string;
}

export class MoveLessonDto {
  @IsDateString({ strict: true })
  @Matches(/T.*(Z|[+-]\d\d:\d\d)$/)
  startAt: string;

  @IsDateString({ strict: true })
  previousStart: string;
}

export class CreateLessonDto {
  @IsString()
  linkId: string;

  @IsDateString()
  startAt: string;

  @IsDateString()
  endAt: string;

  @IsOptional()
  @IsString()
  @MaxLength(LIMITS.subject)
  subject?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(LIMITS.attachments)
  @Matches(UPLOAD_PATH, { each: true, message: UPLOAD_PATH_MESSAGE })
  attachments?: string[];

  @IsOptional()
  @IsUrl(EXTERNAL_URL, {
    message: 'Ссылка на занятие должна начинаться с https://',
  })
  @MaxLength(500)
  meetingUrl?: string;
}
