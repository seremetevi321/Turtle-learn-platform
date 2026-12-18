import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtPayload } from '../auth/jwt-payload.interface';
import { ScheduleService } from './schedule.service';
import {
  CancelLessonDto,
  CreateLessonDto,
  MoveLessonDto,
} from './dto/create-lesson.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class ScheduleController {
  constructor(private readonly scheduleService: ScheduleService) {}

  @Post('teacher/lessons')
  @Roles(Role.TEACHER)
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateLessonDto) {
    return this.scheduleService.createLesson(user.sub, dto);
  }

  @Get('teacher/lessons')
  @Roles(Role.TEACHER)
  listForTeacher(@CurrentUser() user: JwtPayload) {
    return this.scheduleService.listForTeacher(user.sub);
  }

  @Get('student/lessons')
  @Roles(Role.STUDENT)
  listForStudent(@CurrentUser() user: JwtPayload) {
    return this.scheduleService.listForStudent(user.sub);
  }

  @Patch('teacher/lessons/:id/move')
  @Roles(Role.TEACHER)
  move(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: MoveLessonDto,
  ) {
    return this.scheduleService.move(user.sub, id, dto);
  }

  @Patch('teacher/lessons/:id/complete')
  @Roles(Role.TEACHER)
  complete(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.scheduleService.completeLesson(user.sub, id);
  }

  @Patch('teacher/lessons/:id/cancel')
  @Roles(Role.TEACHER)
  cancel(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: CancelLessonDto,
  ) {
    return this.scheduleService.cancelLesson(user.sub, id, dto?.previousStart);
  }
}
