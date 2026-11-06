import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { PayType } from '@prisma/client';
import { LIMITS } from '../../common/validation';

/** Цены пары: сколько платит ученик и сколько из этого получает преподаватель */
export class SetPricingDto {
  @ValidateIf((_o, v) => v !== null)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  pricePerLesson: number | null;

  @ValidateIf((_o, v) => v !== null)
  @IsEnum(PayType)
  teacherPayType: PayType | null;

  @ValidateIf((_o, v) => v !== null)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  teacherPayValue: number | null;
}

export class MoneyRecordDto {
  @IsInt()
  @Min(1)
  @Max(10_000_000)
  amount: number;

  @IsOptional()
  @IsDateString()
  paidAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(LIMITS.shortText)
  note?: string;
}

export class StudentPaymentDto extends MoneyRecordDto {
  @IsString()
  studentId: string;
}

export class TeacherPayoutDto extends MoneyRecordDto {
  @IsString()
  teacherId: string;
}

export class CheckInDto {
  @IsString()
  linkId: string;

  @IsDateString()
  weekStart: string;

  @IsInt()
  @Min(0)
  @Max(30)
  reportedLessons: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;

  @IsOptional()
  @IsString()
  @MaxLength(LIMITS.feedback)
  comment?: string;
}
