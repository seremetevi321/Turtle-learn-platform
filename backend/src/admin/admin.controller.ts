import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from '../auth/guards/admin.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtPayload } from '../auth/jwt-payload.interface';
import { AdminPeopleService } from './admin-people.service';
import { AdminFinanceService } from './admin-finance.service';
import { AdminMonitorService } from './admin-monitor.service';
import { CheckInsService } from './check-ins.service';
import {
  CheckInDto,
  SetPricingDto,
  StudentPaymentDto,
  TeacherPayoutDto,
} from './dto/admin.dto';

@UseGuards(JwtAuthGuard, AdminGuard)
@Controller('admin')
export class AdminController {
  constructor(
    private readonly people: AdminPeopleService,
    private readonly finance: AdminFinanceService,
    private readonly monitor: AdminMonitorService,
  ) {}

  @Get('overview')
  overview(@Query('month') month?: string) {
    return this.people.overview(month);
  }

  // ── Преподаватели ──
  @Get('teachers')
  teachers(@Query('month') month?: string) {
    return this.people.teachers(month);
  }

  @Get('teachers/:id')
  teacher(@Param('id') id: string, @Query('month') month?: string) {
    return this.people.teacher(id, month);
  }

  @Post('teachers/:id/approve')
  approve(@Param('id') id: string) {
    return this.people.approve(id);
  }

  @Post('teachers/:id/dismiss')
  dismiss(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.people.dismiss(user.sub, id);
  }

  @Post('teachers/:id/reset-password')
  resetTeacherPassword(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
  ) {
    return this.people.resetPassword(user.sub, { teacherId: id });
  }

  @Post('lessons/:id/complete')
  completeLesson(@Param('id') id: string) {
    return this.people.settleLesson(id, 'COMPLETED');
  }

  @Post('lessons/:id/cancel')
  cancelLesson(@Param('id') id: string) {
    return this.people.settleLesson(id, 'CANCELLED');
  }

  @Patch('links/:linkId/pricing')
  setPricing(@Param('linkId') linkId: string, @Body() dto: SetPricingDto) {
    return this.people.setPricing(linkId, dto);
  }

  // ── Ученики ──
  @Get('students')
  students(@Query('month') month?: string) {
    return this.people.students(month);
  }

  @Get('students/:id')
  student(@Param('id') id: string) {
    return this.people.student(id);
  }

  @Post('students/:id/reset-password')
  resetStudentPassword(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
  ) {
    return this.people.resetPassword(user.sub, { studentId: id });
  }

  // ── Деньги ──
  @Get('finance')
  ledger(@Query('month') month?: string) {
    return this.finance.ledger(month);
  }

  @Get('finance/records')
  records(@Query('month') month?: string) {
    return this.finance.records(month);
  }

  @Post('payments')
  addPayment(@Body() dto: StudentPaymentDto) {
    return this.finance.addPayment(dto);
  }

  @Delete('payments/:id')
  removePayment(@Param('id') id: string) {
    return this.finance.removePayment(id);
  }

  @Post('payouts')
  addPayout(@Body() dto: TeacherPayoutDto) {
    return this.finance.addPayout(dto);
  }

  @Delete('payouts/:id')
  removePayout(@Param('id') id: string) {
    return this.finance.removePayout(id);
  }

  // ── Переписка и сигналы ──
  @Get('conversations')
  conversations(
    @Query('teacherId') teacherId?: string,
    @Query('studentId') studentId?: string,
  ) {
    return this.monitor.conversations({
      teacherId: teacherId || undefined,
      studentId: studentId || undefined,
    });
  }

  @Get('conversations/:id/messages')
  messages(@Param('id') id: string, @Query('before') before?: string) {
    return this.monitor.messages(id, before || undefined);
  }

  @Get('signals')
  signals() {
    return this.monitor.signals();
  }
}

/** Сверка со стороны ученика — у него, а не у руководителя */
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('student/check-ins')
export class StudentCheckInsController {
  constructor(private readonly checkIns: CheckInsService) {}

  @Get('pending')
  @Roles(Role.STUDENT)
  pending(@CurrentUser() user: JwtPayload) {
    return this.checkIns.pending(user.sub);
  }

  @Post()
  @Roles(Role.STUDENT)
  submit(@CurrentUser() user: JwtPayload, @Body() dto: CheckInDto) {
    return this.checkIns.submit(user.sub, dto);
  }
}
