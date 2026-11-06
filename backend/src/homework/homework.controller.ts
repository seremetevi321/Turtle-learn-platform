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
import { HomeworkService } from './homework.service';
import { CreateHomeworkDto } from './dto/create-homework.dto';
import { SubmitHomeworkDto } from './dto/submit-homework.dto';
import { GradeHomeworkDto } from './dto/grade-homework.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class HomeworkController {
  constructor(private readonly homeworkService: HomeworkService) {}

  @Post('teacher/homework')
  @Roles(Role.TEACHER)
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateHomeworkDto) {
    return this.homeworkService.create(user.sub, dto);
  }

  @Get('teacher/homework')
  @Roles(Role.TEACHER)
  listForTeacher(@CurrentUser() user: JwtPayload) {
    return this.homeworkService.listForTeacher(user.sub);
  }

  @Get('student/homework')
  @Roles(Role.STUDENT)
  listForStudent(@CurrentUser() user: JwtPayload) {
    return this.homeworkService.listForStudent(user.sub);
  }

  @Patch('student/homework/:id/submit')
  @Roles(Role.STUDENT)
  submit(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: SubmitHomeworkDto,
  ) {
    return this.homeworkService.submit(user.sub, id, dto);
  }

  @Patch('teacher/homework/:id/grade')
  @Roles(Role.TEACHER)
  grade(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: GradeHomeworkDto,
  ) {
    return this.homeworkService.grade(user.sub, id, dto);
  }
}
