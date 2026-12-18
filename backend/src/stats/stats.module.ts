import { ParentReportService } from './parent-report.service';
import { Module } from '@nestjs/common';
import { StatsService } from './stats.service';
import { StatsController } from './stats.controller';

@Module({
  providers: [StatsService, ParentReportService],
  controllers: [StatsController],
})
export class StatsModule {}
