import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { LIMITS } from '../../common/validation';
import { Type } from 'class-transformer';

/** Балл по одному критерию при проверке */
export class CriterionScoreDto {
  @IsString()
  id: string;

  @IsInt()
  @Min(0)
  @Max(100)
  awardedPoints: number;

  @IsOptional()
  @IsString()
  @MaxLength(LIMITS.feedback)
  comment?: string;
}

export class GradeSpecialWorkDto {
  /**
   * Итоговый балл. Передаётся, когда у работы нет критериев; при наличии
   * критериев балл считается сервером как их сумма, а это поле игнорируется.
   */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(3000)
  score?: number;

  @IsOptional()
  @IsString()
  @MaxLength(LIMITS.feedback)
  feedback?: string;

  /** Баллы по критериям — по одному на каждый критерий работы */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => CriterionScoreDto)
  criteria?: CriterionScoreDto[];
}

export class FeedbackDto {
  @IsString()
  @MaxLength(LIMITS.feedback)
  feedback: string;
}
