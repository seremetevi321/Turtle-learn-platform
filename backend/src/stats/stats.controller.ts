import { ParentReportService } from './parent-report.service';
import { Header, Controller, Get, Param, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtPayload } from '../auth/jwt-payload.interface';
import { StatsService } from './stats.service';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class StatsController {
  constructor(
    private readonly statsService: StatsService,
    private readonly parent: ParentReportService,
  ) {}

  @Get('student/parent-report')
  @Roles(Role.STUDENT)
  @Header('Cache-Control', 'private, no-store')
  parentReport(@CurrentUser() user: JwtPayload) {
    return this.parent.forStudent(user.sub);
  }

  @Get('teacher/links/:linkId/stats')
  @Roles(Role.TEACHER)
  forLink(@CurrentUser() user: JwtPayload, @Param('linkId') linkId: string) {
    return this.statsService.forLink(user.sub, linkId);
  }

  @Get('student/stats')
  @Roles(Role.STUDENT)
  forStudent(@CurrentUser() user: JwtPayload) {
    return this.statsService.forStudent(user.sub);
  }
}
