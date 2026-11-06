import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  LIMITS,
  UPLOAD_PATH,
  UPLOAD_PATH_MESSAGE,
} from '../../common/validation';
import { Type } from 'class-transformer';
import { ScoreScale, SpecialWorkType } from '@prisma/client';

/** Один критерий оценивания: «К1. Формулировка проблемы — 1 балл» */
export class CriterionInputDto {
  @IsString()
  @MinLength(1)
  @MaxLength(LIMITS.shortText)
  title: string;

  @IsInt()
  @Min(1)
  @Max(100)
  maxPoints: number;
}

export class CreateSpecialWorkDto {
  @IsString()
  linkId: string;

  @IsEnum(SpecialWorkType)
  type: SpecialWorkType;

  @IsEnum(ScoreScale)
  scale: ScoreScale;

  @IsString()
  @MinLength(1)
  @MaxLength(LIMITS.title)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(LIMITS.subject)
  subject?: string;

  @IsOptional()
  @IsString()
  @MaxLength(LIMITS.description)
  description?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(LIMITS.attachments)
  @Matches(UPLOAD_PATH, { each: true, message: UPLOAD_PATH_MESSAGE })
  attachments?: string[];

  @IsOptional()
  @IsDateString()
  dueAt?: string;

  @IsOptional()
  @IsString()
  lessonId?: string;

  /** Темы работы — по ним считаются пробелы в статистике ученика */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  @MaxLength(LIMITS.shortText, { each: true })
  topics?: string[];

  /**
   * Критерии оценивания. Если переданы, итоговый балл работы считается как
   * сумма баллов по критериям, а максимум — как сумма maxPoints
   * (первичный балл ЕГЭ не равен ни 100, ни 5).
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => CriterionInputDto)
  criteria?: CriterionInputDto[];
}
