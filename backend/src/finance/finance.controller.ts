import { Controller, Get, Patch, Query, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtPayload } from '../auth/jwt-payload.interface';
import { FinanceService } from './finance.service';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('teacher/finance')
@Roles(Role.TEACHER)
export class FinanceController {
  constructor(private readonly financeService: FinanceService) {}

  /** month в формате YYYY-MM; без параметра — текущий месяц */
  @Get()
  report(@CurrentUser() user: JwtPayload, @Query('month') month?: string) {
    return this.financeService.getReport(user.sub, month);
  }

  /** Оплату теперь задаёт руководитель — маршруты отвечают понятной ошибкой */
  @Patch('lessons/:lessonId/payment')
  setPayment() {
    return this.financeService.setPayment();
  }

  @Patch('students/:linkId/rate')
  setRate() {
    return this.financeService.setRate();
  }
}
