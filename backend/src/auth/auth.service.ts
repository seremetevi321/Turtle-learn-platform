import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomUUID } from 'crypto';
import { EmailTokenPurpose, Prisma, Role, TeacherStatus } from '@prisma/client';
import { MailService } from '../mail/mail.service';
import { EmailTokensService } from './email-tokens.service';
import { AccessService } from '../common/access.service';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { JwtPayload } from './jwt-payload.interface';
import { SALT_ROUNDS, hashPassword, verifyPassword } from './passwords';

/**
 * Окно, в котором повторный обмен уже заменённого токена — не кража, а
 * гонка: две вкладки одновременно обновили сессию одним и тем же токеном.
 * Без этого окна пользователя с двумя вкладками периодически выкидывало бы.
 */
const REUSE_GRACE_MS = 10_000;

/**
 * Хэш для сравнения, когда пользователя с таким email нет. Без него ответ
 * на «нет такого email» приходил мгновенно, а на «неверный пароль» — через
 * четверть секунды bcrypt, и по времени можно было перебирать адреса.
 */
const DUMMY_HASH = bcrypt.hashSync(
  'timing-equalizer-not-a-password',
  SALT_ROUNDS,
);

interface RefreshClaims {
  sub: string;
  typ: 'refresh';
  /** id записи RefreshToken — по нему токен гасится */
  jti: string;
  family: string;
  exp: number;
}

function sha256(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly access: AccessService,
    private readonly mail: MailService,
    private readonly emailTokens: EmailTokensService,
  ) {}

  /**
   * Пользователь по email без учёта регистра. Новые адреса уже приходят
   * в нижнем регистре, но старые аккаунты могли сохраниться как «Ivan@Mail.ru».
   */
  private findByEmail(email: string) {
    return this.prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
    });
  }

  async register(dto: RegisterDto) {
    if (await this.findByEmail(dto.email)) {
      throw new ConflictException('Пользователь с таким email уже существует');
    }
    const passwordHash = await hashPassword(dto.password);

    // Проверка «есть ли такой email» + создание без транзакции давали гонку:
    // два одновременных запроса проходили проверку, второй падал с 500.
    // Теперь опираемся на уникальный индекс и переводим его ошибку в 409.
    try {
      const user = await this.prisma.user.create({
        data: {
          email: dto.email,
          passwordHash,
          role: dto.role,
          consentAt: new Date(),
          ...(dto.role === Role.TEACHER && {
            // Новый преподаватель ждёт подтверждения руководителя
            teacherProfile: {
              create: { fullName: dto.fullName, status: TeacherStatus.PENDING },
            },
          }),
          ...(dto.role === Role.STUDENT && {
            studentProfile: { create: { fullName: dto.fullName } },
          }),
        },
      });
      // Письмо подтверждения — не дожидаясь отправки: медленный почтовый
      // сервер не должен задерживать регистрацию
      void this.sendVerification(user.id, user.email).catch(() => undefined);
      return this.issueSession(user);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Пользователь с таким email уже существует',
        );
      }
      throw error;
    }
  }

  async login(dto: LoginDto) {
    const user = await this.findByEmail(dto.email);
    // Сравниваем всегда — и с настоящим хэшем, и с фиктивным: время ответа одинаковое
    const matches = await verifyPassword(
      dto.password,
      user?.passwordHash ?? DUMMY_HASH,
    );
    if (!user || !matches) {
      throw new UnauthorizedException('Неверный email или пароль');
    }
    await this.assertNotDismissed(user.id);
    return this.issueSession(user);
  }

  /**
   * Обмен refresh-токена на новую пару с ротацией.
   *
   * Раньше refresh-токен жил 7 дней, каждый обмен выдавал новый, а старый
   * оставался действительным: украденный токен давал доступ навсегда, и
   * выйти «со всех устройств» было нельзя. Теперь:
   * - каждый токен одноразовый: после обмена он погашен;
   * - если погашенный токен предъявлен снова — его украли (или украли
   *   новый), и гасится вся сессия, к которой он относится.
   */
  async refresh(refreshToken: string) {
    const claims = this.verifyRefresh(refreshToken);

    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(refreshToken) },
      include: { user: true },
    });

    if (!stored || stored.id !== claims.jti) {
      throw new UnauthorizedException('Сессия истекла, войдите снова');
    }

    if (stored.expiresAt < new Date() || stored.revokedAt) {
      throw new UnauthorizedException('Сессия истекла, войдите снова');
    }
    if (
      (await this.access.teacherStatus(stored.userId)) ===
      TeacherStatus.DISMISSED
    ) {
      await this.revokeFamily(stored.family);
      throw new UnauthorizedException(
        'Доступ закрыт — обратитесь к руководителю',
      );
    }

    return this.issueSession(stored.user, stored.family, stored.id);
  }

  /** Уволенный преподаватель не входит; причина — понятным текстом */
  private async assertNotDismissed(userId: string) {
    if ((await this.access.teacherStatus(userId)) === TeacherStatus.DISMISSED) {
      throw new ForbiddenException('Доступ закрыт — обратитесь к руководителю');
    }
  }

  /**
   * Кто я: роль, допуск преподавателя и доступ к кабинету руководителя.
   * Экран «ждёт подтверждения» опрашивает его, чтобы открыться сам.
   */
  async me(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        email: true,
        emailVerifiedAt: true,
        teacherProfile: { select: { fullName: true, avatarUrl: true } },
        studentProfile: { select: { fullName: true, avatarUrl: true } },
      },
    });
    const profile = user.teacherProfile ?? user.studentProfile;
    return {
      ...(await this.publicUser(user)),
      fullName: profile?.fullName ?? null,
      // Подпись ссылки добавит SignedUploadsInterceptor
      avatarUrl: profile?.avatarUrl ?? null,
    };
  }

  private async publicUser(user: {
    id: string;
    role: Role;
    email: string | null;
    emailVerifiedAt?: Date | null;
  }) {
    return {
      id: user.id,
      role: user.role,
      email: user.email,
      emailVerified: !!user.emailVerifiedAt,
      isAdmin: await this.access.isAdmin(user.id),
      teacherStatus: await this.access.teacherStatus(user.id),
    };
  }

  /** Выход: гасит текущую сессию (все её токены), остальные устройства не трогает */
  async logout(refreshToken: string) {
    try {
      const claims = this.verifyRefresh(refreshToken);
      await this.revokeFamily(claims.family);
    } catch {
      // Токен уже недействителен — значит, и выходить не из чего
    }
    return { ok: true };
  }

  /** Выход на всех устройствах — например, если телефон потерян */
  async logoutEverywhere(userId: string) {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { ok: true };
  }

  /**
   * Смена пароля. Все сессии, кроме новой, закрываются: если пароль меняют
   * из-за подозрения на взлом, чужое устройство должно потерять доступ сразу.
   */
  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    if (!(await verifyPassword(dto.currentPassword, user.passwordHash))) {
      throw new BadRequestException('Текущий пароль указан неверно');
    }
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException('Новый пароль совпадает с текущим');
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await hashPassword(dto.newPassword) },
    });
    await this.logoutEverywhere(userId);
    return this.issueSession(user);
  }

  // ─── Почта: подтверждение и восстановление пароля ─────────────────

  /** Что умеет сервер — например, можно ли восстановить пароль по почте */
  serverConfig() {
    return { emailEnabled: this.mail.enabled };
  }

  private async sendVerification(userId: string, email: string | null) {
    if (!email || !this.mail.enabled) return;
    const token = await this.emailTokens.issue(
      userId,
      EmailTokenPurpose.VERIFY_EMAIL,
    );
    await this.mail.send({
      to: email,
      subject: 'Подтвердите почту',
      text: 'Здравствуйте! Вы зарегистрировались на TurtleLearn. Подтвердите, пожалуйста, что это ваша почта: на неё придёт ссылка, если вы забудете пароль.\n\nСсылка действует 3 дня. Если вы не регистрировались, просто проигнорируйте письмо.',
      action: {
        label: 'Подтвердить почту',
        url: `${this.mail.appUrl}/verify-email?token=${token}`,
      },
    });
  }

  /** Отправить письмо подтверждения ещё раз — не чаще раза в минуту */
  async resendVerification(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, email: true, emailVerifiedAt: true },
    });
    if (user.emailVerifiedAt) return { ok: true, alreadyVerified: true };
    if (!this.mail.enabled) {
      throw new BadRequestException(
        'Отправка писем на сайте пока не настроена',
      );
    }
    if (
      !(await this.emailTokens.cooledDown(
        user.id,
        EmailTokenPurpose.VERIFY_EMAIL,
      ))
    ) {
      throw new BadRequestException(
        'Письмо уже отправлено — подождите минуту, прежде чем просить ещё',
      );
    }
    await this.sendVerification(user.id, user.email);
    return { ok: true };
  }

  async verifyEmail(token: string) {
    const userId = await this.emailTokens.consume(
      token,
      EmailTokenPurpose.VERIFY_EMAIL,
    );
    await this.prisma.user.update({
      where: { id: userId },
      data: { emailVerifiedAt: new Date() },
    });
    return { ok: true };
  }

  /**
   * Запрос сброса пароля. Ответ всегда одинаковый — есть такой адрес или
   * нет: иначе по ответу можно было бы выяснить, кто зарегистрирован.
   */
  async forgotPassword(email: string) {
    const user = await this.findByEmail(email);
    if (
      user?.email &&
      this.mail.enabled &&
      (await this.emailTokens.cooledDown(
        user.id,
        EmailTokenPurpose.RESET_PASSWORD,
      ))
    ) {
      const token = await this.emailTokens.issue(
        user.id,
        EmailTokenPurpose.RESET_PASSWORD,
      );
      void this.mail.send({
        to: user.email,
        subject: 'Восстановление пароля',
        text: 'Кто-то, возможно вы, попросил сменить пароль на TurtleLearn. Нажмите на кнопку и задайте новый пароль.\n\nСсылка действует 1 час. Если вы ничего не просили, просто проигнорируйте письмо — пароль останется прежним.',
        action: {
          label: 'Задать новый пароль',
          url: `${this.mail.appUrl}/reset-password?token=${token}`,
        },
      });
    }
    return { ok: true };
  }

  /**
   * Новый пароль по ссылке из письма. Все прежние сессии закрываются,
   * почта считается подтверждённой (человек открыл письмо), и сразу
   * выдаётся новая сессия — входить заново не нужно.
   */
  async resetPassword(token: string, newPassword: string) {
    const userId = await this.emailTokens.consume(
      token,
      EmailTokenPurpose.RESET_PASSWORD,
    );
    await this.assertNotDismissed(userId);
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash: await hashPassword(newPassword),
        emailVerifiedAt: new Date(),
      },
    });
    await this.logoutEverywhere(userId);
    return this.issueSession(user);
  }

  private verifyRefresh(token: string): RefreshClaims {
    try {
      const claims = this.jwt.verify<RefreshClaims>(token, {
        secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });
      if (claims.typ !== 'refresh' || !claims.jti || !claims.family)
        throw new Error();
      return claims;
    } catch {
      throw new UnauthorizedException('Сессия истекла, войдите снова');
    }
  }

  private revokeFamily(family: string) {
    return this.prisma.refreshToken.updateMany({
      where: { family, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /**
   * Выдаёт access + refresh. При обмене (previousId) старый токен
   * помечается заменённым в той же транзакции, что создаётся новый.
   */
  private async issueSession(
    user: {
      id: string;
      role: Role;
      email: string | null;
      emailVerifiedAt?: Date | null;
    },
    family: string = randomUUID(),
    previousId?: string,
  ) {
    const payload: JwtPayload = {
      sub: user.id,
      role: user.role,
      email: user.email,
    };

    const accessToken = this.jwt.sign(
      { ...payload, typ: 'access' },
      {
        secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        expiresIn:
          this.config.get<JwtSignOptions['expiresIn']>('JWT_ACCESS_TTL') ??
          '15m',
      },
    );

    const tokenId = randomUUID();
    const refreshToken = this.jwt.sign(
      { sub: user.id, typ: 'refresh', jti: tokenId, family },
      {
        secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
        expiresIn:
          this.config.get<JwtSignOptions['expiresIn']>('JWT_REFRESH_TTL') ??
          '7d',
      },
    );
    const { exp } = this.jwt.decode<{ exp: number }>(refreshToken);

    const issued = await this.prisma.$transaction(async (tx) => {
      if (previousId) {
        // Условный UPDATE сериализует одновременные обмены. Допускаем
        // ещё одну вкладку только в пределах окна и только один раз.
        const claim = await tx.refreshToken.updateMany({
          where: {
            id: previousId,
            family,
            userId: user.id,
            revokedAt: null,
            replacedById: null,
            expiresAt: { gt: new Date() },
          },
          data: { replacedById: tokenId },
        });
        if (!claim.count) {
          const previous = await tx.refreshToken.findUnique({
            where: { id: previousId },
          });
          if (
            !previous?.replacedById ||
            previous.revokedAt ||
            previous.expiresAt <= new Date()
          )
            return false;
          const grace = await tx.refreshToken.updateMany({
            where: {
              id: previous.replacedById,
              family,
              userId: user.id,
              revokedAt: null,
              graceUsedAt: null,
              createdAt: { gt: new Date(Date.now() - REUSE_GRACE_MS) },
            },
            data: { graceUsedAt: new Date() },
          });
          if (!grace.count) {
            await tx.refreshToken.updateMany({
              where: { family, revokedAt: null },
              data: { revokedAt: new Date() },
            });
            return false;
          }
        }
      }
      await tx.refreshToken.create({
        data: {
          id: tokenId,
          userId: user.id,
          tokenHash: sha256(refreshToken),
          family,
          expiresAt: new Date(exp * 1000),
        },
      });
      return true;
    });
    if (!issued)
      throw new UnauthorizedException('Сессия истекла, войдите снова');

    // Чистим просроченные записи пользователя попутно, без отдельного крона
    void this.prisma.refreshToken
      .deleteMany({ where: { userId: user.id, expiresAt: { lt: new Date() } } })
      .catch(() => undefined);
    // Активность для кабинета руководителя: вход или обновление сессии
    void this.prisma.user
      .update({ where: { id: user.id }, data: { lastSeenAt: new Date() } })
      .catch(() => undefined);

    return {
      accessToken,
      refreshToken,
      user: await this.publicUser(user),
    };
  }
}
