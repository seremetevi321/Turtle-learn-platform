import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';

/**
 * Ротация refresh-токенов — самое чувствительное место авторизации,
 * поэтому проверяется на имитации базы в памяти: обмен, повторное
 * предъявление (кража), гонка двух вкладок, выход.
 */

interface TokenRow {
  id: string;
  userId: string;
  tokenHash: string;
  family: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedById: string | null;
  graceUsedAt: Date | null;
  createdAt: Date;
}

function memoryPrisma() {
  const user = {
    id: 'u1',
    role: 'TEACHER',
    email: 'ivan@mail.ru',
    passwordHash: 'x',
  };
  const tokens: TokenRow[] = [];

  // Достаточно для запросов сервиса: равенство и условие { gt }
  const matches = (row: TokenRow, where: Record<string, unknown>) =>
    Object.entries(where).every(([key, value]) => {
      const actual = row[key as keyof TokenRow];
      if (value && typeof value === 'object' && 'gt' in value) {
        return actual instanceof Date && actual > (value as { gt: Date }).gt;
      }
      return actual === value;
    });

  const refreshToken = {
    findUnique: async ({
      where,
      include,
    }: {
      where: Partial<TokenRow>;
      include?: unknown;
    }) => {
      const row = tokens.find((t) => matches(t, where));
      return row ? { ...row, ...(include ? { user } : {}) } : null;
    },
    create: async ({ data }: { data: Partial<TokenRow> }) => {
      const row = {
        revokedAt: null,
        replacedById: null,
        graceUsedAt: null,
        createdAt: new Date(),
        ...data,
      } as TokenRow;
      tokens.push(row);
      return row;
    },
    updateMany: async ({
      where,
      data,
    }: {
      where: Partial<TokenRow>;
      data: Partial<TokenRow>;
    }) => {
      const hit = tokens.filter((t) => matches(t, where));
      hit.forEach((t) => Object.assign(t, data));
      return { count: hit.length };
    },
    deleteMany: async () => ({ count: 0 }),
  };

  const prisma = {
    user: { findFirst: async () => user, update: async () => user },
    refreshToken,
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma),
  };
  return { prisma, tokens };
}

function makeService() {
  const { prisma, tokens } = memoryPrisma();
  const config = new ConfigService({
    JWT_ACCESS_SECRET: 'a'.repeat(48),
    JWT_REFRESH_SECRET: 'b'.repeat(48),
  });
  const access = {
    isAdmin: async () => false,
    teacherStatus: async () => null,
  };
  const service = new AuthService(
    prisma as never,
    new JwtService({}),
    config,
    access as never,
    { enabled: false } as never,
    {} as never,
  );
  return { service, tokens };
}

/** Подменяем вход: пароль не важен, нужна только выдача сессии */
async function loggedIn(service: AuthService) {
  return (
    service as unknown as {
      issueSession: (u: {
        id: string;
        role: string;
        email: string;
      }) => Promise<{
        refreshToken: string;
        accessToken: string;
      }>;
    }
  ).issueSession({ id: 'u1', role: 'TEACHER', email: 'ivan@mail.ru' });
}

describe('AuthService: ротация refresh-токенов', () => {
  it('обмен выдаёт новый токен и гасит старый', async () => {
    const { service, tokens } = makeService();
    const first = await loggedIn(service);

    const second = await service.refresh(first.refreshToken);

    expect(second.refreshToken).not.toBe(first.refreshToken);
    expect(tokens).toHaveLength(2);
    expect(tokens[0].replacedById).toBe(tokens[1].id);
  });

  it('повторный обмен в окне терпимости — не кража (две вкладки)', async () => {
    const { service, tokens } = makeService();
    const first = await loggedIn(service);
    await service.refresh(first.refreshToken);

    const parallel = await service.refresh(first.refreshToken);

    expect(parallel.refreshToken).toBeDefined();
    expect(tokens.every((t) => t.revokedAt === null)).toBe(true);
  });

  it('окно терпимости — только одна дополнительная выдача', async () => {
    const { service, tokens } = makeService();
    const first = await loggedIn(service);
    await service.refresh(first.refreshToken);
    await service.refresh(first.refreshToken); // вторая вкладка — можно

    // Третье предъявление того же токена — уже кража
    await expect(service.refresh(first.refreshToken)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(tokens.every((t) => t.revokedAt !== null)).toBe(true);
  });

  it('повторный обмен вне окна — кража: гасится вся сессия', async () => {
    const { service, tokens } = makeService();
    const first = await loggedIn(service);
    const second = await service.refresh(first.refreshToken);
    // Наследник выдан давно — окно терпимости прошло
    tokens[1].createdAt = new Date(Date.now() - 5 * 60_000);

    await expect(service.refresh(first.refreshToken)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(tokens.every((t) => t.revokedAt !== null)).toBe(true);
    // И честный наследник тоже больше не работает
    await expect(service.refresh(second.refreshToken)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('после выхода токен не обменивается', async () => {
    const { service } = makeService();
    const session = await loggedIn(service);

    await service.logout(session.refreshToken);

    await expect(service.refresh(session.refreshToken)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('access-токен не годится как refresh-токен', async () => {
    const { service } = makeService();
    const session = await loggedIn(service);
    await expect(service.refresh(session.accessToken)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('выход в одной сессии не трогает другую', async () => {
    const { service } = makeService();
    const phone = await loggedIn(service);
    const laptop = await loggedIn(service);

    await service.logout(phone.refreshToken);

    await expect(service.refresh(laptop.refreshToken)).resolves.toBeDefined();
  });
});
