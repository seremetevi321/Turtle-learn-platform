import {
  Body,
  Controller,
  Get,
  Query,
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
import { FilesService } from './files.service';
import { CreateFileItemDto } from './dto/create-file-item.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('files')
export class FilesController {
  constructor(private readonly filesService: FilesService) {}

  @Post()
  @Roles(Role.TEACHER, Role.STUDENT)
  add(@CurrentUser() user: JwtPayload, @Body() dto: CreateFileItemDto) {
    return this.filesService.addFile(user.sub, user.role, dto);
  }

  @Get('search')
  @Roles(Role.TEACHER, Role.STUDENT)
  search(@CurrentUser() user: JwtPayload, @Query('q') q: string) {
    return this.filesService.search(user.sub, user.role, q);
  }

  @Get('link/:linkId')
  @Roles(Role.TEACHER, Role.STUDENT)
  listForLink(
    @CurrentUser() user: JwtPayload,
    @Param('linkId') linkId: string,
  ) {
    return this.filesService.listForLink(user.sub, user.role, linkId);
  }
}
