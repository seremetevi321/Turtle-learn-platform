import { Controller, Get, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtPayload } from '../auth/jwt-payload.interface';
import { AchievementsService } from './achievements.service';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('student/achievements')
@Roles(Role.STUDENT)
export class AchievementsController {
  constructor(private readonly achievementsService: AchievementsService) {}

  @Get()
  list(@CurrentUser() user: JwtPayload) {
    return this.achievementsService.getForStudent(user.sub);
  }
}
