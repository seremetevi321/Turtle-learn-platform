import {
  Body,
  Controller,
  Delete,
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
import { GoalsService } from './goals.service';
import { CreateGoalDto } from './dto/create-goal.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('student/goals')
@Roles(Role.STUDENT)
export class GoalsController {
  constructor(private readonly goalsService: GoalsService) {}

  @Post()
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateGoalDto) {
    return this.goalsService.create(user.sub, dto);
  }

  @Get()
  list(@CurrentUser() user: JwtPayload) {
    return this.goalsService.listForStudent(user.sub);
  }

  @Patch('steps/:stepId/toggle')
  toggleStep(@CurrentUser() user: JwtPayload, @Param('stepId') stepId: string) {
    return this.goalsService.toggleStep(user.sub, stepId);
  }

  @Delete(':goalId')
  remove(@CurrentUser() user: JwtPayload, @Param('goalId') goalId: string) {
    return this.goalsService.remove(user.sub, goalId);
  }
}
