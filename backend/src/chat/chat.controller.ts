import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtPayload } from '../auth/jwt-payload.interface';
import { ConversationsService } from './conversations.service';
import { AddMembersDto, CreateGroupDto, RenameGroupDto } from './dto/chat.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.TEACHER, Role.STUDENT)
@Controller('chat')
export class ChatController {
  constructor(private readonly conversations: ConversationsService) {}

  /** Все беседы пользователя: личные диалоги и группы, свежие сверху */
  @Get('conversations')
  list(@CurrentUser() user: JwtPayload) {
    return this.conversations.listForUser(user);
  }

  /** История страницами: ?before=<id самого старого из загруженных> */
  @Get('conversations/:id/messages')
  messages(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Query('before') before?: string,
    @Query('limit') limit?: string,
  ) {
    return this.conversations.messages(
      id,
      user,
      before,
      limit ? Number(limit) || undefined : undefined,
    );
  }

  @Post('conversations/:id/read')
  @HttpCode(200)
  markRead(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.conversations.markRead(id, user.sub);
  }

  /** Счётчик для пункта меню «Чаты» */
  @Get('unread')
  unread(@CurrentUser() user: JwtPayload) {
    return this.conversations.unreadTotal(user.sub);
  }

  // ─── Группы: создаёт и ведёт преподаватель ─────────────────────

  @Post('groups')
  @Roles(Role.TEACHER)
  createGroup(@CurrentUser() user: JwtPayload, @Body() dto: CreateGroupDto) {
    return this.conversations.createGroup(user, dto.title, dto.linkIds);
  }

  @Patch('groups/:id')
  @Roles(Role.TEACHER)
  rename(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: RenameGroupDto,
  ) {
    return this.conversations.renameGroup(user, id, dto.title);
  }

  @Post('groups/:id/members')
  @Roles(Role.TEACHER)
  addMembers(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: AddMembersDto,
  ) {
    return this.conversations.addMembers(user, id, dto.linkIds);
  }

  @Delete('groups/:id/members/:userId')
  @Roles(Role.TEACHER)
  removeMember(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Param('userId') userId: string,
  ) {
    return this.conversations.removeMember(user, id, userId);
  }

  @Delete('groups/:id')
  @Roles(Role.TEACHER)
  deleteGroup(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.conversations.deleteGroup(user, id);
  }
}
