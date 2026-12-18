import { AutoCloseService } from './auto-close.service';
import { Module } from '@nestjs/common';
import { ScheduleService } from './schedule.service';
import { ScheduleController } from './schedule.controller';

@Module({
  providers: [ScheduleService, AutoCloseService],
  controllers: [ScheduleController],
})
export class ScheduleModule {}
