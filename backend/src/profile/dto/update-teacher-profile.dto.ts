import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { isValidTimezone } from '../../common/timezone';
import {
  IMAGE_UPLOAD_MESSAGE,
  IMAGE_UPLOAD_PATH,
  trimString,
} from '../../common/validation';

@ValidatorConstraint({ name: 'timezone' })
class IsIanaTimezone implements ValidatorConstraintInterface {
  validate(value: unknown) {
    return typeof value === 'string' && isValidTimezone(value);
  }
  defaultMessage() {
    return 'Неизвестный часовой пояс — например, Europe/Moscow';
  }
}

export class UpdateTeacherProfileDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(2, { message: 'Укажите имя' })
  @MaxLength(80)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(600)
  bio?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  subjects?: string[];

  /**
   * Часовой пояс: по нему постоянное расписание превращается в уроки, а
   * финансы режутся по месяцам. Меняется в профиле преподавателя.
   */
  @IsOptional()
  @Validate(IsIanaTimezone)
  timezone?: string;

  /** Фото профиля; null — убрать фото */
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @Matches(IMAGE_UPLOAD_PATH, { message: IMAGE_UPLOAD_MESSAGE })
  avatarUrl?: string | null;
}
