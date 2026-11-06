import { BadRequestException, Injectable } from '@nestjs/common';
import { EmailTokenPurpose } from '@prisma/client';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

/** Сколько живёт ссылка из письма */
export const TOKEN_TTL_MS: Record<EmailTokenPurpose, number> = {
  VERIFY_EMAIL: 3 * 24 * 60 * 60 * 1000,
  RESET_PASSWORD: 60 * 60 * 1000,
};

/** Не чаще одного письма одного вида в минуту на человека */
export const RESEND_COOLDOWN_MS = 60 * 1000;

/**
 * Одноразовые ссылки из писем. Сам токен уходит только в письмо, в базе —
 * его хэш. Новая ссылка гасит прежние неиспользованные того же вида:
 * действует только последнее письмо.
 */
@Injectable()
export class EmailTokensService {
  constructor(private readonly prisma: PrismaService) {}

  /** Можно ли уже отправить новое письмо этого вида */
  async cooledDown(userId: string, purpose: EmailTokenPurpose) {
    const last = await this.prisma.emailToken.findFirst({
      where: { userId, purpose },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    return !last || Date.now() - last.createdAt.getTime() > RESEND_COOLDOWN_MS;
  }

  async issue(userId: string, purpose: EmailTokenPurpose) {
    const token = randomBytes(32).toString('base64url');
    await this.prisma.$transaction([
      this.prisma.emailToken.deleteMany({
        where: { userId, purpose, usedAt: null },
      }),
      this.prisma.emailToken.create({
        data: {
          userId,
          purpose,
          tokenHash: sha256(token),
          expiresAt: new Date(Date.now() + TOKEN_TTL_MS[purpose]),
        },
      }),
    ]);
    return token;
  }

  /**
   * Погасить ссылку и вернуть, чья она. Гашение — условным UPDATE: два
   * одновременных перехода по одной ссылке не сработают оба.
   */
  async consume(token: string, purpose: EmailTokenPurpose) {
    const record = await this.prisma.emailToken.findUnique({
      where: { tokenHash: sha256(token) },
    });
    const invalid = new BadRequestException(
      purpose === EmailTokenPurpose.RESET_PASSWORD
        ? 'Ссылка для смены пароля устарела или уже использована — запросите новую'
        : 'Ссылка подтверждения устарела или уже использована — отправьте письмо ещё раз',
    );
    if (
      !record ||
      record.purpose !== purpose ||
      record.usedAt ||
      record.expiresAt < new Date()
    ) {
      throw invalid;
    }
    const { count } = await this.prisma.emailToken.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (!count) throw invalid;
    return record.userId;
  }
}
