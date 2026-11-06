import { Injectable } from '@nestjs/common';
import { Role, TeacherStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const TTL_MS = 30_000;
/** Кэш не растёт бесконечно: при переполнении просто начинается заново */
const MAX_ENTRIES = 10_000;

/**
 * Кто руководитель и допущен ли преподаватель к работе.
 *
 * Руководитель — пользователь с ролью ADMIN или с отметкой isAdmin, которую
 * ставит команда `npm run make-admin`. Обычно это аккаунт преподавателя с
 * дополнительным доступом: руководитель сам ведёт учеников. Раньше доступ
 * давала почта из настроек, но почту при регистрации никто не подтверждает:
 * кто первым зарегистрировал адрес из списка, тот и получал кабинет.
 *
 * Оба ответа нужны почти на каждом запросе, поэтому кэшируются на 30 секунд;
 * после увольнения или подтверждения кэш сбрасывается сразу.
 */
@Injectable()
export class AccessService {
  private readonly adminCache = new Map<
    string,
    { value: boolean; at: number }
  >();
  private readonly statusCache = new Map<
    string,
    { value: TeacherStatus | null; at: number }
  >();

  constructor(private readonly prisma: PrismaService) {}

  async isAdmin(userId: string): Promise<boolean> {
    const cached = this.adminCache.get(userId);
    if (cached && Date.now() - cached.at < TTL_MS) return cached.value;
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { isAdmin: true, role: true },
    });
    const value = !!user && (user.role === Role.ADMIN || user.isAdmin);
    if (this.adminCache.size > MAX_ENTRIES) this.adminCache.clear();
    this.adminCache.set(userId, { value, at: Date.now() });
    return value;
  }

  /** Статус преподавателя по userId; null — у пользователя нет профиля преподавателя */
  async teacherStatus(userId: string): Promise<TeacherStatus | null> {
    const cached = this.statusCache.get(userId);
    if (cached && Date.now() - cached.at < TTL_MS) return cached.value;
    const profile = await this.prisma.teacherProfile.findUnique({
      where: { userId },
      select: { status: true },
    });
    const value = profile?.status ?? null;
    if (this.statusCache.size > MAX_ENTRIES) this.statusCache.clear();
    this.statusCache.set(userId, { value, at: Date.now() });
    return value;
  }

  forget(userId: string) {
    this.adminCache.delete(userId);
    this.statusCache.delete(userId);
  }
}
