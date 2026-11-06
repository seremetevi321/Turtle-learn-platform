import {
  Body,
  Controller,
  Get,
  Param,
  ParseEnumPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Role, SpecialWorkType } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtPayload } from '../auth/jwt-payload.interface';
import { SpecialWorkService } from './special-work.service';
import { CreateSpecialWorkDto } from './dto/create-special-work.dto';
import { SubmitSpecialWorkDto } from './dto/submit-special-work.dto';
import { FeedbackDto, GradeSpecialWorkDto } from './dto/grade-special-work.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class SpecialWorkController {
  constructor(private readonly specialWorkService: SpecialWorkService) {}

  @Post('teacher/special-work')
  @Roles(Role.TEACHER)
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateSpecialWorkDto) {
    return this.specialWorkService.create(user.sub, dto);
  }

  @Get('teacher/special-work')
  @Roles(Role.TEACHER)
  listForTeacher(@CurrentUser() user: JwtPayload) {
    return this.specialWorkService.listForTeacher(user.sub);
  }

  /** Критерии последней работы того же типа — чтобы не вбивать их заново */
  @Get('teacher/special-work/criteria-template')
  @Roles(Role.TEACHER)
  criteriaTemplate(
    @CurrentUser() user: JwtPayload,
    @Query('type', new ParseEnumPipe(SpecialWorkType)) type: SpecialWorkType,
  ) {
    return this.specialWorkService.criteriaTemplate(user.sub, type);
  }

  @Get('student/special-work')
  @Roles(Role.STUDENT)
  listForStudent(@CurrentUser() user: JwtPayload) {
    return this.specialWorkService.listForStudent(user.sub);
  }

  @Get('student/special-work/mock-exam-history')
  @Roles(Role.STUDENT)
  mockExamHistory(@CurrentUser() user: JwtPayload) {
    return this.specialWorkService.mockExamHistory(user.sub);
  }

  @Patch('student/special-work/:id/submit')
  @Roles(Role.STUDENT)
  submit(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: SubmitSpecialWorkDto,
  ) {
    return this.specialWorkService.submit(user.sub, id, dto);
  }

  @Patch('teacher/special-work/:id/feedback')
  @Roles(Role.TEACHER)
  setFeedback(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: FeedbackDto,
  ) {
    return this.specialWorkService.setFeedback(user.sub, id, dto.feedback);
  }

  @Patch('teacher/special-work/:id/grade')
  @Roles(Role.TEACHER)
  grade(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: GradeSpecialWorkDto,
  ) {
    return this.specialWorkService.grade(user.sub, id, dto);
  }
}
