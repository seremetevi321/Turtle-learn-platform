import { INestApplicationContext, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpAdapterHost } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { IoAdapter } from '@nestjs/platform-socket.io';
import helmet from 'helmet';
import type { ServerOptions } from 'socket.io';
import { PrismaExceptionFilter } from './common/prisma-exception.filter';

/**
 * Адаптер сокетов с CORS из конфигурации. В декораторе шлюза origin
 * вычислялся при импорте — до чтения .env, и сокеты фактически работали
 * с «*», хотя HTTP был ограничен адресом фронтенда.
 */
class ConfiguredIoAdapter extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly corsOrigin: string,
  ) {
    super(app);
  }

  createIOServer(port: number, options?: ServerOptions) {
    return super.createIOServer(port, {
      ...options,
      cors: { origin: this.corsOrigin, credentials: true },
      // Сообщение чата — до 4000 символов, но правка доски бывает крупнее:
      // длинный штрих ручки — это сотни точек, выделение — десятки элементов
      maxHttpBufferSize: 512 * 1024,
    });
  }
}

/**
 * Глобальная настройка приложения: заголовки, валидация, ошибки базы,
 * CORS, сокеты. Одна функция для main.ts и для тестов — чтобы тесты
 * проверяли приложение ровно в той конфигурации, в которой оно работает.
 */
export function configureApp(app: NestExpressApplication) {
  const config = app.get(ConfigService);
  const corsOrigin =
    config.get<string>('CORS_ORIGIN') ?? 'http://localhost:3000';

  // Заголовки безопасности (nosniff, frameguard и т.д.). CORP ослаблен:
  // файлы из /uploads открываются с фронтенда на другом порту/домене.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

  // За обратным прокси без этого лимиты считали бы всех одним адресом
  if (config.get('TRUST_PROXY') === 'true') app.set('trust proxy', 1);

  // whitelist: поля, не описанные в DTO, отбрасываются, а с
  // forbidNonWhitelisted запрос с лишними полями получает 400
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  // Ошибки базы — в осмысленные 400/404/409 вместо безликого 500
  app.useGlobalFilters(
    new PrismaExceptionFilter(app.get(HttpAdapterHost).httpAdapter),
  );

  app.enableCors({ origin: corsOrigin, credentials: true });
  app.useWebSocketAdapter(new ConfiguredIoAdapter(app, corsOrigin));

  // При остановке (Ctrl+C, docker stop) соединения с базой закрываются
  // корректно, а открытые доски успевают сохраниться
  app.enableShutdownHooks();
  return app;
}
