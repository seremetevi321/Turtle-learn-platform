import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtPayload } from '../auth/jwt-payload.interface';
import { VideoLessonsService } from './video-lessons.service';
import { CreateVideoLessonDto } from './dto/create-video-lesson.dto';

@Controller()
export class VideoLessonsController {
  constructor(private readonly videoLessonsService: VideoLessonsService) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post('teacher/video-lessons')
  @Roles(Role.TEACHER)
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateVideoLessonDto) {
    return this.videoLessonsService.create(user.sub, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get('teacher/video-lessons')
  @Roles(Role.TEACHER)
  listOwn(@CurrentUser() user: JwtPayload) {
    return this.videoLessonsService.listOwn(user.sub);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get('student/video-lessons')
  @Roles(Role.STUDENT)
  listForStudent(@CurrentUser() user: JwtPayload) {
    return this.videoLessonsService.listForStudent(user.sub);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Delete('teacher/video-lessons/:id')
  @Roles(Role.TEACHER)
  remove(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.videoLessonsService.remove(user.sub, id);
  }
}
