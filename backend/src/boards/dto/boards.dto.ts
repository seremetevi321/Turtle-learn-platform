import {
  IsIn,
  IsInt,
  Max,
  Min,
  ValidateIf,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { UPLOAD_PATH } from '../../common/validation';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateBoardDto {
  @IsString()
  linkId: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  title: string;
}

export class RenameBoardDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  title: string;
}

export class BoardRoomDto {
  @IsString()
  @MaxLength(64)
  boardId: string;
}

const formats = ['plain', 'grid', 'large', 'ruled'] as const;
export class BoardPaperDto extends BoardRoomDto {
  @IsIn(formats)
  paper: (typeof formats)[number];

  @IsOptional()
  @Matches(/^#[a-f0-9]{6}$/i)
  backgroundColor?: string | null;

  @IsOptional()
  @Matches(/^#[a-f0-9]{6}$/i)
  gridColor?: string | null;

  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(100)
  gridOpacity?: number;

  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(2147483646)
  expectedRevision?: number;
}

export class BoardFileDto {
  @IsString()
  @MaxLength(64)
  boardId: string;

  @IsString()
  @MaxLength(100)
  fileId: string;

  @IsString()
  @Matches(UPLOAD_PATH)
  url: string;

  @IsIn(['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
  mimeType: string;
}

export class BoardCursorDto {
  @IsString()
  @MaxLength(64)
  boardId: string;

  @IsNumber({ allowNaN: false, allowInfinity: false })
  x: number;

  @IsNumber({ allowNaN: false, allowInfinity: false })
  y: number;

  @IsOptional()
  @IsIn(['pointer', 'laser'])
  tool?: 'pointer' | 'laser';
}
