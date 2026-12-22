import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  ArrayUnique,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { LIMITS } from '../../common/validation';

export const MAX_TRAINING_ITEMS = 60;

export class PlanEntryDto {
  @IsInt()
  @Min(1)
  @Max(40)
  number: number;

  @IsInt()
  @Min(1)
  @Max(20)
  count: number;
}

/** Подбор заданий: «№4 × 5, №6 × 3» */
export class BankSelectionDto {
  @IsOptional() @IsBoolean() repeatMistakes?: boolean;
  @IsOptional() @IsString() @MaxLength(80) collectionId?: string;

  /** Ученик — чтобы не давать то, что он уже решал. Можно не указывать */
  @IsOptional()
  @IsString()
  linkId?: string;

  @IsString()
  @MaxLength(40)
  examCode: string;

  @IsOptional()
  @IsIn(['all', 'base', 'own', 'builtin'])
  scope?: 'all' | 'base' | 'own' | 'builtin';

  @IsOptional()
  @IsIn(['basic', 'advanced'])
  level?: 'basic' | 'advanced';
}
export class PickTasksDto extends BankSelectionDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @ArrayUnique((entry: PlanEntryDto) => entry?.number)
  @Type(() => PlanEntryDto)
  plan: PlanEntryDto[];

  /** Задания, которые уже в подборке — при замене одного их не повторяем */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3 * MAX_TRAINING_ITEMS)
  @IsString({ each: true })
  exclude?: string[];
}

export class CreateTrainingDto {
  @IsOptional()
  @IsBoolean()
  asHomework?: boolean;

  @IsString()
  linkId: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(LIMITS.title)
  title: string;

  @IsString()
  @MaxLength(40)
  examCode: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_TRAINING_ITEMS)
  @IsString({ each: true })
  taskIds: string[];

  @IsOptional()
  @IsDateString()
  dueAt?: string;
}

export class AnswerEntryDto {
  @IsString()
  itemId: string;

  @IsString()
  @MaxLength(500)
  answer: string;
}

export class SaveAnswersDto {
  @IsArray()
  @ArrayMaxSize(MAX_TRAINING_ITEMS)
  @ValidateNested({ each: true })
  @ArrayUnique((entry: AnswerEntryDto) => entry?.itemId)
  @Type(() => AnswerEntryDto)
  answers: AnswerEntryDto[];
}
