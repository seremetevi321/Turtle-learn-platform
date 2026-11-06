import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** Потолок суммы: Int в базе — 2^31, а больше миллиона за урок — опечатка */
const MAX_AMOUNT = 1_000_000;

export class SetPaymentDto {
  /** null — «как обычно», то есть считать по ставке ученика */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_AMOUNT)
  paidAmount?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  paymentNote?: string;
}

export class SetRateDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_AMOUNT)
  ratePerLesson?: number | null;
}
