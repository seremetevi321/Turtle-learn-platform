/**
 * Дымовой тест всего приложения без настоящей базы.
 *
 * Проверяет то, что не ловит компилятор: что граф зависимостей Nest
 * собирается целиком (модули, шлюз сокетов, глобальные guard/interceptor),
 * и что защитные слои реально работают на HTTP-запросах — валидация,
 * авторизация, подписанные ссылки, лимиты частоты, фильтр ошибок Prisma.
 *
 * Prisma подменена заглушкой: любой метод модели возвращает пустой результат.
 */
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';
process.env.JWT_ACCESS_SECRET = 'a'.repeat(48);
process.env.JWT_REFRESH_SECRET = 'b'.repeat(48);
process.env.CORS_ORIGIN = 'http://localhost:3000';

import { INestApplication } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { configureApp } from '../src/app.setup';
import { signUploadUrl } from '../src/uploads/signed-url';

/** Заглушка Prisma: prisma.<модель>.<метод>() → пустой результат */
function prismaStub(overrides: Record<string, unknown> = {}) {
  const model = new Proxy(
    {},
    {
      get: (_t, method: string) => async () => {
        if (method === 'findMany' || method === 'groupBy') return [];
        if (method === 'count') return 0;
        if (method.endsWith('Many')) return { count: 0 };
        return null;
      },
    },
  );
  return new Proxy(overrides, {
    get: (target, prop: string) => {
      if (prop in target) return target[prop];
      if (prop === '$queryRaw') return async () => [{ '?column?': 1 }];
      if (prop === '$executeRaw') return async () => 0;
      if (prop === '$transaction')
        return async (arg: unknown) =>
          typeof arg === 'function'
            ? arg(target)
            : Promise.all(arg as Promise<unknown>[]);
      if (prop === '$connect' || prop === '$disconnect')
        return async () => undefined;
      if (prop === 'then') return undefined;
      return model;
    },
  });
}

describe('Приложение (дымовой тест)', () => {
  let app: INestApplication;
  let jwt: JwtService;
  const prisma = prismaStub();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();

    // Ровно та же настройка, что в main.ts
    app = configureApp(
      moduleRef.createNestApplication<NestExpressApplication>(),
    );
    await app.init();
    jwt = moduleRef.get(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  const tokenFor = (role: 'TEACHER' | 'STUDENT') =>
    jwt.sign(
      { sub: 'user-1', role, email: 'x@y.ru', typ: 'access' },
      { secret: process.env.JWT_ACCESS_SECRET, expiresIn: '5m' },
    );

  it('собирает граф зависимостей и отвечает на /health', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok', database: 'ok' });
  });

  it('валидация: вход с некорректным email — 400, а не 500', async () => {
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'не-почта', password: 'x' })
      .expect(400);
  });

  it('валидация: регистрация родителем запрещена', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: 'p@x.ru',
        password: '12345678',
        fullName: 'Родитель',
        role: 'PARENT',
      })
      .expect(400);
    expect(JSON.stringify(res.body)).toContain('TEACHER или STUDENT');
  });

  it('без токена закрытые маршруты отвечают 401', async () => {
    await request(app.getHttpServer()).get('/chat/conversations').expect(401);
    await request(app.getHttpServer()).get('/teacher/students').expect(401);
  });

  it('refresh-токен не принимается вместо access-токена', async () => {
    const refreshLike = jwt.sign(
      { sub: 'user-1', role: 'TEACHER', typ: 'refresh' },
      { secret: process.env.JWT_ACCESS_SECRET, expiresIn: '5m' },
    );
    await request(app.getHttpServer())
      .get('/teacher/students')
      .set('Authorization', `Bearer ${refreshLike}`)
      .expect(401);
  });

  it('роли: ученик не может создать группу', async () => {
    await request(app.getHttpServer())
      .post('/chat/groups')
      .set('Authorization', `Bearer ${tokenFor('STUDENT')}`)
      .send({ title: 'Группа', linkIds: ['l1'] })
      .expect(403);
  });

  it('прямой привязки ученика по id больше нет', async () => {
    await request(app.getHttpServer())
      .post('/teacher/students')
      .set('Authorization', `Bearer ${tokenFor('TEACHER')}`)
      .send({ studentId: 'someone-else' })
      .expect(404);
  });

  it('файлы: без подписи — 403, с поддельной подписью — 403', async () => {
    await request(app.getHttpServer()).get('/uploads/1-abc.pdf').expect(403);
    await request(app.getHttpServer())
      .get('/uploads/1-abc.pdf?exp=9999999999&sig=fake')
      .expect(403);
  });

  it('файлы: валидная подпись проходит проверку (файла нет — 404)', async () => {
    const signed = signUploadUrl('/uploads/1-abc.pdf');
    await request(app.getHttpServer()).get(signed).expect(404);
  });

  it('вложение — только загруженный файл, не внешняя ссылка', async () => {
    const res = await request(app.getHttpServer())
      .post('/files')
      .set('Authorization', `Bearer ${tokenFor('TEACHER')}`)
      .send({
        linkId: 'l1',
        title: 'Конспект',
        fileUrl: 'https://evil.example/x.pdf',
      })
      .expect(400);
    expect(JSON.stringify(res.body)).toContain('загруженным на платформу');
  });

  it('ссылка на занятие: javascript: отклоняется', async () => {
    await request(app.getHttpServer())
      .post('/teacher/lessons')
      .set('Authorization', `Bearer ${tokenFor('TEACHER')}`)
      .send({
        linkId: 'l1',
        startAt: '2026-10-05T14:00:00.000Z',
        endAt: '2026-10-05T15:00:00.000Z',
        meetingUrl: 'javascript:alert(1)',
      })
      .expect(400);
  });

  it('финансы: некорректный месяц — 400, а не 500', async () => {
    (prisma as Record<string, unknown>).teacherProfile = {
      findUnique: async () => ({ id: 't1', timezone: 'Europe/Moscow' }),
    };
    await request(app.getHttpServer())
      .get('/teacher/finance?month=2026-13')
      .set('Authorization', `Bearer ${tokenFor('TEACHER')}`)
      .expect(400);
    delete (prisma as Record<string, unknown>).teacherProfile;
  });

  it('ошибка Prisma P2025 превращается в 404', async () => {
    (prisma as Record<string, unknown>).teacherProfile = {
      findUniqueOrThrow: async () => {
        throw new Prisma.PrismaClientKnownRequestError('not found', {
          code: 'P2025',
          clientVersion: '6.16.3',
        });
      },
    };
    await request(app.getHttpServer()).get('/public/teachers/nope').expect(404);
    delete (prisma as Record<string, unknown>).teacherProfile;
  });

  it('подписывает пути к файлам в ответах API', async () => {
    (prisma as Record<string, unknown>).teacherProfile = {
      findUniqueOrThrow: async () => ({
        id: 't1',
        avatarUrl: '/uploads/1-ava.png',
      }),
    };
    const res = await request(app.getHttpServer())
      .get('/public/teachers/t1')
      .expect(200);
    expect(res.body.avatarUrl).toMatch(/^\/uploads\/1-ava\.png\?exp=\d+&sig=/);
    delete (prisma as Record<string, unknown>).teacherProfile;
  });

  it('путь к файлу в обычном текстовом поле не подписывается', async () => {
    (prisma as Record<string, unknown>).teacherProfile = {
      findUniqueOrThrow: async () => ({
        id: 't1',
        fullName: '/uploads/1-stolen.pdf',
        avatarUrl: null,
      }),
    };
    const res = await request(app.getHttpServer())
      .get('/public/teachers/t1')
      .expect(200);
    expect(res.body.fullName).toBe('/uploads/1-stolen.pdf');
    delete (prisma as Record<string, unknown>).teacherProfile;
  });

  const tokenAs = (sub: string, role: 'TEACHER' | 'STUDENT') =>
    jwt.sign(
      { sub, role, email: `${sub}@y.ru`, typ: 'access' },
      { secret: process.env.JWT_ACCESS_SECRET, expiresIn: '5m' },
    );

  it('кабинет руководителя закрыт для обычного преподавателя', async () => {
    await request(app.getHttpServer())
      .get('/admin/overview')
      .set('Authorization', `Bearer ${tokenAs('plain-teacher', 'TEACHER')}`)
      .expect(403);
  });

  it('неподтверждённый преподаватель не работает, но может заполнить профиль', async () => {
    (prisma as Record<string, unknown>).teacherProfile = {
      findUnique: async () => ({ id: 't-pending', status: 'PENDING' }),
    };
    const token = tokenAs('pending-teacher', 'TEACHER');
    const res = await request(app.getHttpServer())
      .get('/teacher/students')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
    expect(JSON.stringify(res.body)).toContain('подтверждения');
    await request(app.getHttpServer())
      .get('/teacher/profile')
      .set('Authorization', `Bearer ${token}`)
      .expect((r) => expect(r.status).not.toBe(403));
    delete (prisma as Record<string, unknown>).teacherProfile;
  });

  it('уволенный преподаватель получает отказ сразу, не дожидаясь конца токена', async () => {
    (prisma as Record<string, unknown>).teacherProfile = {
      findUnique: async () => ({ id: 't-gone', status: 'DISMISSED' }),
    };
    const res = await request(app.getHttpServer())
      .get('/teacher/students')
      .set('Authorization', `Bearer ${tokenAs('gone-teacher', 'TEACHER')}`)
      .expect(403);
    expect(JSON.stringify(res.body)).toContain('Доступ закрыт');
    delete (prisma as Record<string, unknown>).teacherProfile;
  });

  it('преподаватель не видит, сколько ученик платит центру', async () => {
    (prisma as Record<string, unknown>).teacherProfile = {
      findUnique: async () => ({ id: 't1', status: 'APPROVED' }),
    };
    (prisma as Record<string, unknown>).teacherStudentLink = {
      findMany: async () => [
        {
          id: 'l1',
          pricePerLesson: 3000,
          teacherPayType: 'PERCENT',
          teacherPayValue: 60,
          student: { fullName: 'Ученик' },
        },
      ],
    };
    const res = await request(app.getHttpServer())
      .get('/teacher/students')
      .set('Authorization', `Bearer ${tokenAs('price-teacher', 'TEACHER')}`)
      .expect(200);
    expect(res.body[0]).not.toHaveProperty('pricePerLesson');
    expect(res.body[0]).not.toHaveProperty('teacherPayValue');
    expect(res.body[0].teacherPayPerLesson).toBe(1800);
    delete (prisma as Record<string, unknown>).teacherProfile;
    delete (prisma as Record<string, unknown>).teacherStudentLink;
  });

  it('лимит частоты на вход: 11-я попытка за минуту — 429', async () => {
    const server = app.getHttpServer();
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      const res = await request(server)
        .post('/auth/login')
        .send({ email: 'brute@x.ru', password: 'wrong' });
      statuses.push(res.status);
    }
    expect(statuses[statuses.length - 1]).toBe(429);
  });
});
