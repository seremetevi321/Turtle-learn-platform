import { IsString, Length } from 'class-validator';

export class RedeemInviteDto {
  @IsString()
  @Length(6, 12, { message: 'Код приглашения введён не полностью' })
  code: string;
}
