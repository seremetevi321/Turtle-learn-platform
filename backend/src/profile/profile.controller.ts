import { AllowPending } from '../auth/decorators/allow-pending.decorator';
import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtPayload } from '../auth/jwt-payload.interface';
import { ProfileService } from './profile.service';
import { UpdateTeacherProfileDto } from './dto/update-teacher-profile.dto';
import { UpdateStudentProfileDto } from './dto/update-student-profile.dto';

@Controller()
export class ProfileController {
  constructor(private readonly profileService: ProfileService) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get('teacher/profile')
  @Roles(Role.TEACHER)
  @AllowPending()
  getTeacherProfile(@CurrentUser() user: JwtPayload) {
    return this.profileService.getTeacherProfile(user.sub);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Patch('teacher/profile')
  @Roles(Role.TEACHER)
  @AllowPending()
  updateTeacherProfile(
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateTeacherProfileDto,
  ) {
    return this.profileService.updateTeacherProfile(user.sub, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get('student/profile')
  @Roles(Role.STUDENT)
  getStudentProfile(@CurrentUser() user: JwtPayload) {
    return this.profileService.getStudentProfile(user.sub);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Patch('student/profile')
  @Roles(Role.STUDENT)
  updateStudentProfile(
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateStudentProfileDto,
  ) {
    return this.profileService.updateStudentProfile(user.sub, dto);
  }

  // Публичная страница учителя — доступна без авторизации
  @Get('public/teachers/:teacherId')
  getPublicTeacherProfile(@Param('teacherId') teacherId: string) {
    return this.profileService.getPublicTeacherProfile(teacherId);
  }
}
