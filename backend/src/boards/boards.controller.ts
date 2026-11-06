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
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtPayload } from '../auth/jwt-payload.interface';
import { BoardsService } from './boards.service';
import { CreateBoardDto, RenameBoardDto } from './dto/boards.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.TEACHER, Role.STUDENT)
@Controller('boards')
export class BoardsController {
  constructor(private readonly boards: BoardsService) {}

  @Get()
  list(@CurrentUser() user: JwtPayload, @Query('linkId') linkId = '') {
    return this.boards.list(user, linkId);
  }

  /** Тетрадь пары — создаётся при первом открытии */
  @Get('main')
  main(@CurrentUser() user: JwtPayload, @Query('linkId') linkId = '') {
    return this.boards.main(user, linkId);
  }

  @Post()
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateBoardDto) {
    return this.boards.create(user, dto.linkId, dto.title);
  }

  @Get(':id')
  get(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.boards.get(user, id);
  }

  @Patch(':id')
  rename(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: RenameBoardDto,
  ) {
    return this.boards.rename(user, id, dto.title);
  }

  @Delete(':id')
  remove(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.boards.remove(user, id);
  }
}
