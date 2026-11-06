import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from '../auth/guards/admin.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtPayload } from '../auth/jwt-payload.interface';
import { ShowcaseService } from './showcase.service';
import { ShowcaseCardDto, ShowcaseOrderDto } from './dto/showcase.dto';

/** Главная страница: карточки видны всем, вход не нужен */
@Controller('public/showcase')
export class PublicShowcaseController {
  constructor(private readonly showcase: ShowcaseService) {}

  @Get()
  list() {
    return this.showcase.listPublic();
  }
}

/** Управление витриной — только руководитель */
@UseGuards(JwtAuthGuard, AdminGuard)
@Controller('admin/showcase')
export class AdminShowcaseController {
  constructor(private readonly showcase: ShowcaseService) {}

  @Get()
  list() {
    return this.showcase.listAll();
  }

  @Post()
  create(@CurrentUser() user: JwtPayload, @Body() dto: ShowcaseCardDto) {
    return this.showcase.create(user.sub, dto);
  }

  // Порядок объявлен до маршрута с :id, чтобы «order» не принимался за id
  @Put('order')
  reorder(@Body() dto: ShowcaseOrderDto) {
    return this.showcase.reorder(dto.ids);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: ShowcaseCardDto,
  ) {
    return this.showcase.update(user.sub, id, dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.showcase.remove(id);
  }
}
