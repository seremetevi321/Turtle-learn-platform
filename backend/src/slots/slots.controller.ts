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
import { SlotsService } from './slots.service';
import { CreateSlotDto } from './dto/create-slot.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('teacher/students/:linkId/slots')
@Roles(Role.TEACHER)
export class SlotsController {
  constructor(private readonly slotsService: SlotsService) {}

  @Get()
  list(@CurrentUser() user: JwtPayload, @Param('linkId') linkId: string) {
    return this.slotsService.list(user.sub, linkId);
  }

  @Post()
  create(
    @CurrentUser() user: JwtPayload,
    @Param('linkId') linkId: string,
    @Body() dto: CreateSlotDto,
  ) {
    return this.slotsService.create(user.sub, linkId, dto);
  }

  @Post('regenerate')
  regenerate(@CurrentUser() user: JwtPayload, @Param('linkId') linkId: string) {
    return this.slotsService.regenerate(user.sub, linkId);
  }

  @Delete(':slotId')
  remove(
    @CurrentUser() user: JwtPayload,
    @Param('linkId') linkId: string,
    @Param('slotId') slotId: string,
  ) {
    return this.slotsService.remove(user.sub, linkId, slotId);
  }
}
