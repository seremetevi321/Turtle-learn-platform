import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

async function bootstrap() {
  const app = configureApp(
    await NestFactory.create<NestExpressApplication>(AppModule),
  );
  const port = Number(app.get(ConfigService).get('PORT') ?? 4000);
  await app.listen(port);
  new Logger('Bootstrap').log(
    `API: http://localhost:${port} · проверка: /health`,
  );
}
void bootstrap();
