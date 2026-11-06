import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { validateEnv } from './config/env.validation';
import { AppController } from './app.controller';
import { PrismaModule } from './prisma/prisma.module';
import { CommonModule } from './common/common.module';
import { MailModule } from './mail/mail.module';
import { AuthModule } from './auth/auth.module';
import { LinksModule } from './links/links.module';
import { ScheduleModule } from './schedule/schedule.module';
import { HomeworkModule } from './homework/homework.module';
import { FilesModule } from './files/files.module';
import { VideoLessonsModule } from './video-lessons/video-lessons.module';
import { ChatModule } from './chat/chat.module';
import { ProfileModule } from './profile/profile.module';
import { GoalsModule } from './goals/goals.module';
import { AchievementsModule } from './achievements/achievements.module';
import { SpecialWorkModule } from './special-work/special-work.module';
import { UploadsModule } from './uploads/uploads.module';
import { FinanceModule } from './finance/finance.module';
import { SlotsModule } from './slots/slots.module';
import { StatsModule } from './stats/stats.module';
import { NotificationsModule } from './notifications/notifications.module';
import { BankModule } from './bank/bank.module';
import { AdminModule } from './admin/admin.module';
import { BoardsModule } from './boards/boards.module';
import { ShowcaseModule } from './showcase/showcase.module';
import { SignedUploadsInterceptor } from './uploads/signed-uploads.interceptor';
import { HidePricesInterceptor } from './common/hide-prices.interceptor';

@Module({
  imports: [
    // Окружение проверяется до старта модулей: без секретов приложение
    // не поднимется с понятной ошибкой, а не упадёт на первом входе
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    // Общий лимит — 300 запросов в минуту с адреса: обычной работе хватает
    // с запасом (колокольчик, списки), а скрипт-перебор упирается быстро.
    // Для входа и регистрации лимиты жёстче — см. AuthController.
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 300 }]),
    PrismaModule,
    CommonModule,
    MailModule,
    AuthModule,
    LinksModule,
    ScheduleModule,
    HomeworkModule,
    FilesModule,
    VideoLessonsModule,
    ChatModule,
    ProfileModule,
    GoalsModule,
    AchievementsModule,
    SpecialWorkModule,
    BankModule,
    AdminModule,
    BoardsModule,
    ShowcaseModule,
    // /uploads больше не раздаётся статикой — только по подписанным
    // ссылкам через UploadsController
    UploadsModule,
    FinanceModule,
    SlotsModule,
    StatsModule,
    NotificationsModule,
  ],
  controllers: [AppController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_INTERCEPTOR, useClass: SignedUploadsInterceptor },
    { provide: APP_INTERCEPTOR, useClass: HidePricesInterceptor },
  ],
})
export class AppModule {}
