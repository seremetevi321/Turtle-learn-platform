import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { LIMITS } from '../../common/validation';
import { MAX_TRAINING_ITEMS } from './training.dto';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateMockVariantDto {
  @Transform(trim)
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
  @IsBoolean()
  isPublic?: boolean;
}

export class UpdateMockVariantDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(LIMITS.title)
  title?: string;

  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;
}

/** Выдать пробник: из сохранённого варианта или из только что собранного */
export class AssignMockDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsString({ each: true })
  linkIds: string[];

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(LIMITS.title)
  title: string;

  @IsOptional()
  @IsString()
  variantId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  examCode?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_TRAINING_ITEMS)
  @IsString({ each: true })
  taskIds?: string[];

  @IsOptional()
  @IsDateString()
  dueAt?: string;
}
