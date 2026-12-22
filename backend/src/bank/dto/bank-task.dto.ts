import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { AnswerType } from '@prisma/client';
import {
  LIMITS,
  UPLOAD_PATH,
  UPLOAD_PATH_MESSAGE,
} from '../../common/validation';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class BankTaskDto {
  @IsOptional() @IsString() @MaxLength(120) subtopic?: string;
  @IsOptional() @IsString() @MaxLength(120) prototype?: string;
  @IsOptional() @IsString() @MaxLength(1500) hint?: string;
  @IsOptional() @IsString() @MaxLength(40) page?: string;
  @IsOptional() @IsString() @MaxLength(80) bookNumber?: string;
  @IsOptional() @IsInt() @Min(1900) @Max(2100) year?: number;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(50, { each: true })
  tags?: string[];
  @IsOptional() @IsIn(['basic', 'advanced', 'hard', '']) difficulty?: string;

  @IsString()
  @MaxLength(40)
  examCode: string;

  @IsInt()
  @Min(1)
  @Max(40)
  number: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(LIMITS.shortText)
  topic?: string;

  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Добавьте условие задания' })
  @MaxLength(LIMITS.answer)
  condition: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(LIMITS.attachments)
  @Matches(UPLOAD_PATH, { each: true, message: UPLOAD_PATH_MESSAGE })
  images?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(LIMITS.attachments)
  @Matches(UPLOAD_PATH, { each: true, message: UPLOAD_PATH_MESSAGE })
  attachments?: string[];

  /** Правильный ответ; несколько допустимых — через «|» */
  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Укажите правильный ответ' })
  @MaxLength(500)
  answer: string;

  @IsEnum(AnswerType)
  answerType: AnswerType;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(LIMITS.answer)
  solution?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(LIMITS.title)
  source?: string;

  /** В базовый банк (только для администраторов банка) или в свой */
  @IsOptional()
  @IsIn(['base', 'own'])
  target?: 'base' | 'own';
}

export class CollectionActionDto {
  @IsIn(['submit', 'withdraw', 'approve', 'reject', 'archive']) action:
    'submit' | 'withdraw' | 'approve' | 'reject' | 'archive';
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}
export class BankListQueryDto {
  @IsOptional() @IsString() @MaxLength(80) collectionId?: string;
  @IsOptional() @IsIn(['basic', 'advanced', 'hard']) difficulty?: string;

  @IsString()
  @MaxLength(40)
  examCode: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(40)
  number?: number;

  @IsOptional()
  @IsIn(['all', 'base', 'own', 'builtin'])
  scope?: 'all' | 'base' | 'own' | 'builtin';

  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(2000000)
  skip?: number;
}
