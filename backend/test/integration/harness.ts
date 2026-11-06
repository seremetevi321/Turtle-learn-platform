/**
 * Стенд для интеграционных тестов на настоящей базе PostgreSQL.
 *
 * Поднимает приложение целиком (все модули, guard'ы, перехватчики, сокеты)
 * в той же конфигурации, что main.ts, и даёт помощники: зарегистрировать
 * преподавателя и ученика, связать их кодом, получить руководителя.
 *
 * База берётся из TEST_DATABASE_URL и ПОЛНОСТЬЮ очищается перед каждым
 * файлом тестов, поэтому в имени базы обязано быть слово «test» — чтобы
 * случайно не стереть рабочую.
 */
import { INestApplication } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { PrismaClient, TeacherStatus } from '@prisma/client';
import * as request from 'supertest';
import { io, type Socket } from 'socket.io-client';
import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const url = process.env.TEST_DATABASE_URL;
if (!url || !/test/i.test(new URL(url).pathname)) {
  throw new Error(
    'Задайте TEST_DATABASE_URL с базой, в имени которой есть «test» ' +
      '(например, postgresql://postgres:postgres@localhost:5432/tutor_test). ' +
      'Перед запуском: TEST_DATABASE_URL=… npx prisma migrate deploy',
  );
}
process.env.DATABASE_URL = url;
process.env.JWT_ACCESS_SECRET ??= 'int-access-'.padEnd(48, 'a');
process.env.JWT_REFRESH_SECRET ??= 'int-refresh-'.padEnd(48, 'b');
process.env.CORS_ORIGIN ??= 'http://localhost:3000';

// Загруженные в тестах файлы — во временную папку, а не в рабочую uploads
process.chdir(mkdtempSync(join(tmpdir(), 'turtle-int-')));

// Импорты приложения — после настройки окружения
/* eslint-disable @typescript-eslint/no-require-imports */
const { AppModule } = require('../../src/app.module');
const { configureApp } = require('../../src/app.setup');
const { PrismaService } = require('../../src/prisma/prisma.service');
const { AccessService } = require('../../src/common/access.service');
const { MailService } = require('../../src/mail/mail.service');
const { ThrottlerStorage } = require('@nestjs/throttler');
/* eslint-enable @typescript-eslint/no-require-imports */

/**
 * В песочнице без бинарного движка Prisma клиент работает через драйвер pg
 * (PRISMA_TEST_ADAPTER=pg). На обычной машине переменная не нужна.
 */
function testPrismaClass() {
  if (process.env.PRISMA_TEST_ADAPTER !== 'pg') return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { PrismaPg } = require('@prisma/adapter-pg');
  return class extends PrismaClient {
    constructor() {
      super({ adapter: new PrismaPg({ connectionString: url }) } as never);
    }
    async onModuleInit() {
      await this.$connect();
    }
    async onModuleDestroy() {
      await this.$disconnect();
    }
  };
}

export interface Session {
  token: string;
  refreshToken: string;
  userId: string;
  email: string;
  password: string;
}

export interface Harness {
  app: INestApplication;
  prisma: PrismaClient;
  /** Сбросить кэш прав пользователя — после правки статуса прямо в базе */
  forget: (userId: string) => void;
  http: () => ReturnType<typeof request>;
  baseUrl: string;
  close: () => Promise<void>;
}

let counter = 0;
const uniq = () => `${Date.now().toString(36)}${(counter++).toString(36)}`;

/** Письма, «отправленные» в тестах: фальшивая почта вместо SMTP */
export interface SentMail {
  to: string;
  subject: string;
  text: string;
  action?: { label: string; url: string };
}

export async function createHarness(
  options: { mailbox?: SentMail[] } = {},
): Promise<Harness> {
  let builder = Test.createTestingModule({ imports: [AppModule] })
    // Лимиты частоты проверяет дымовой тест; здесь они мешали бы сценариям
    .overrideProvider(ThrottlerStorage)
    .useValue({
      increment: async () => ({
        totalHits: 1,
        timeToExpire: 0,
        isBlocked: false,
        timeToBlockExpire: 0,
      }),
    });
  if (options.mailbox) {
    const box = options.mailbox;
    builder = builder.overrideProvider(MailService).useValue({
      enabled: true,
      appUrl: 'http://localhost:3000',
      send: async (m: SentMail) => {
        box.push(m);
        return true;
      },
    });
  }
  const Custom = testPrismaClass();
  if (Custom)
    builder = builder.overrideProvider(PrismaService).useClass(Custom);
  const moduleRef = await builder.compile();

  const app = configureApp(
    moduleRef.createNestApplication<NestExpressApplication>({ logger: false }),
  );
  await app.listen(0);
  const prisma = app.get(PrismaService) as PrismaClient;
  await resetDatabase(prisma);
  const address = app.getHttpServer().address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    app,
    prisma,
    forget: (userId: string) => app.get(AccessService).forget(userId),
    http: () => request(app.getHttpServer()),
    baseUrl,
    close: () => app.close(),
  };
}

/** Очистить все таблицы, кроме истории миграций */
export async function resetDatabase(prisma: PrismaClient) {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename::text AS tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (!tables.length) return;
  const list = tables.map((t) => `"${t.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`);
}

export const auth = (s: Session) => ({ Authorization: `Bearer ${s.token}` });

export async function register(
  h: Harness,
  role: 'TEACHER' | 'STUDENT',
  fullName = role === 'TEACHER' ? 'Мария Иванова' : 'Петя Сидоров',
): Promise<Session> {
  const email = `${role.toLowerCase()}-${uniq()}@test.ru`;
  const password = 'password-123';
  const res = await h
    .http()
    .post('/auth/register')
    .send({ email, password, fullName, role, consent: true })
    .expect(201);
  return {
    token: res.body.accessToken,
    refreshToken: res.body.refreshToken,
    userId: res.body.user.id,
    email,
    password,
  };
}

/** Преподаватель, уже подтверждённый руководителем */
export async function teacher(h: Harness, fullName?: string) {
  const s = await register(h, 'TEACHER', fullName);
  await h.prisma.teacherProfile.update({
    where: { userId: s.userId },
    data: { status: TeacherStatus.APPROVED },
  });
  h.forget(s.userId);
  return s;
}

export const student = (h: Harness, fullName?: string) =>
  register(h, 'STUDENT', fullName);

/** Руководитель: преподаватель с отметкой isAdmin (как после make-admin) */
export async function admin(h: Harness) {
  const s = await teacher(h, 'Руководитель');
  await h.prisma.user.update({
    where: { id: s.userId },
    data: { isAdmin: true },
  });
  h.forget(s.userId);
  return s;
}

/** Связать преподавателя и ученика кодом приглашения; вернуть id пары */
export async function link(h: Harness, t: Session, s: Session) {
  const invite = await h
    .http()
    .post('/teacher/invites')
    .set(auth(t))
    .expect(201);
  const res = await h
    .http()
    .post('/student/invites/redeem')
    .set(auth(s))
    .send({ code: invite.body.code })
    .expect(201);
  return res.body.id as string;
}

/** Подключение к пространству сокетов с токеном пользователя */
export function connect(h: Harness, ns: string, s: Session): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = io(`${h.baseUrl}${ns}`, {
      auth: { token: s.token },
      transports: ['websocket'],
      forceNew: true,
    });
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', (e) => reject(e));
  });
}

export function emitAck<T = Record<string, unknown>>(
  socket: Socket,
  event: string,
  payload: unknown,
): Promise<T> {
  return socket.timeout(5000).emitWithAck(event, payload) as Promise<T>;
}

/** Дождаться события на сокете */
export function nextEvent<T = unknown>(socket: Socket, event: string) {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`нет события ${event}`)),
      5000,
    );
    socket.once(event, (data: T) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

/** Момент времени со сдвигом в часах от «сейчас» — для занятий */
export const hoursFromNow = (hours: number) =>
  new Date(Date.now() + hours * 3_600_000).toISOString();
