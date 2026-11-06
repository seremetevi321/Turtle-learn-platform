import { IsOptional, IsString, MaxLength } from 'class-validator';
import { LIMITS } from '../../common/validation';

export class GradeHomeworkDto {
  @IsOptional()
  @IsString()
  @MaxLength(20)
  grade?: string;

  @IsOptional()
  @IsString()
  @MaxLength(LIMITS.feedback)
  feedback?: string;
}
