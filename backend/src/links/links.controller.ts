import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtPayload } from '../auth/jwt-payload.interface';
import { LinksService } from './links.service';
import { CreateNoteDto } from './dto/create-note.dto';
import { RedeemInviteDto } from './dto/redeem-invite.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class LinksController {
  constructor(private readonly linksService: LinksService) {}

  @Get('teacher/students')
  @Roles(Role.TEACHER)
  listMyStudents(@CurrentUser() user: JwtPayload) {
    return this.linksService.listForTeacher(user.sub);
  }

  @Get('teacher/students/archived')
  @Roles(Role.TEACHER)
  listArchived(@CurrentUser() user: JwtPayload) {
    return this.linksService.listArchivedForTeacher(user.sub);
  }

  /** Преподаватель завершает занятия: история остаётся, писать в пару нельзя */
  @Post('teacher/students/:linkId/archive')
  @HttpCode(200)
  @Roles(Role.TEACHER)
  archive(@CurrentUser() user: JwtPayload, @Param('linkId') linkId: string) {
    return this.linksService.archiveByTeacher(user.sub, linkId);
  }

  /** Ученик сам уходит от преподавателя */
  @Post('student/teachers/:linkId/leave')
  @HttpCode(200)
  @Roles(Role.STUDENT)
  leave(@CurrentUser() user: JwtPayload, @Param('linkId') linkId: string) {
    return this.linksService.leaveByStudent(user.sub, linkId);
  }

  @Get('student/teachers')
  @Roles(Role.STUDENT)
  listMyTeachers(@CurrentUser() user: JwtPayload) {
    return this.linksService.listForStudent(user.sub);
  }

  @Post('teacher/invites')
  @Roles(Role.TEACHER)
  createInvite(@CurrentUser() user: JwtPayload) {
    return this.linksService.createInvite(user.sub);
  }

  @Get('teacher/invites')
  @Roles(Role.TEACHER)
  listInvites(@CurrentUser() user: JwtPayload) {
    return this.linksService.listInvites(user.sub);
  }

  @Delete('teacher/invites/:id')
  @Roles(Role.TEACHER)
  revokeInvite(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.linksService.revokeInvite(user.sub, id);
  }

  // Перебор кодов: 8 символов из 32 — это много, но без лимита всё равно незачем
  @Post('student/invites/redeem')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Roles(Role.STUDENT)
  redeemInvite(@CurrentUser() user: JwtPayload, @Body() dto: RedeemInviteDto) {
    return this.linksService.redeemInvite(user.sub, dto.code);
  }

  @Post('teacher/students/:linkId/notes')
  @Roles(Role.TEACHER)
  addNote(
    @CurrentUser() user: JwtPayload,
    @Param('linkId') linkId: string,
    @Body() dto: CreateNoteDto,
  ) {
    return this.linksService.addNote(linkId, user.sub, dto.text);
  }

  @Get('teacher/students/:linkId/notes')
  @Roles(Role.TEACHER)
  listNotes(@CurrentUser() user: JwtPayload, @Param('linkId') linkId: string) {
    return this.linksService.listNotes(linkId, user.sub);
  }
}
