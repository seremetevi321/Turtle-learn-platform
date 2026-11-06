import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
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
  trimString as trim,
} from '../../common/validation';

export class ShowcaseCardDto {
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Укажите имя преподавателя' })
  @MaxLength(80)
  fullName: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @Matches(IMAGE_UPLOAD_PATH, { message: IMAGE_UPLOAD_MESSAGE })
  photoUrl?: string | null;

  @IsArray()
  @ArrayMaxSize(6, { message: 'Не больше 6 предметов' })
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? value
          .map((v) => (typeof v === 'string' ? v.trim() : v))
          .filter((v) => v !== '')
      : value,
  )
  subjects: string[];

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  headline?: string;

  @Transform(trim)
  @IsString()
  @MinLength(10, { message: 'Расскажите о преподавателе хотя бы пару фраз' })
  @MaxLength(1200)
  description: string;

  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;
}

export class ShowcaseOrderDto {
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsString({ each: true })
  ids: string[];
}
