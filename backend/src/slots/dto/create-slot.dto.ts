import {
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { EXTERNAL_URL } from '../../common/validation';

export class CreateSlotDto {
  /** 1 — понедельник … 7 — воскресенье */
  @IsInt()
  @Min(1)
  @Max(7)
  weekday: number;

  /** Минуты от полуночи в поясе преподавателя: 17:00 → 1020 */
  @IsInt()
  @Min(0)
  @Max(1439)
  startMinutes: number;

  @IsOptional()
  @IsInt()
  @Min(15)
  @Max(300)
  durationMinutes?: number;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  subject?: string;

  @IsOptional()
  @IsUrl(EXTERNAL_URL, {
    message: 'Ссылка на занятие должна начинаться с https://',
  })
  @MaxLength(500)
  meetingUrl?: string;
}
