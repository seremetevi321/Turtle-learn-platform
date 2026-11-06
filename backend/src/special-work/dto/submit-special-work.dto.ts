import {
  ArrayMaxSize,
  IsArray,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  LIMITS,
  UPLOAD_PATH,
  UPLOAD_PATH_MESSAGE,
} from '../../common/validation';

export class SubmitSpecialWorkDto {
  @IsOptional()
  @IsString()
  @MaxLength(LIMITS.answer)
  submissionText?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(LIMITS.attachments)
  @Matches(UPLOAD_PATH, { each: true, message: UPLOAD_PATH_MESSAGE })
  submissionFiles?: string[];
}
