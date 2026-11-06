import { IsString, MaxLength, MinLength } from 'class-validator';
import { LIMITS } from '../../common/validation';

export class CreateNoteDto {
  @IsString()
  @MinLength(1)
  @MaxLength(LIMITS.note)
  text: string;
}
