import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { memoryStorage } from 'multer';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtPayload } from '../auth/jwt-payload.interface';
import { BankService } from './bank.service';
import { BankImportService } from './bank-import.service';
import { TrainingsService } from './trainings.service';
import { MockExamsService } from './mock-exams.service';
import {
  AssignMockDto,
  CreateMockVariantDto,
  UpdateMockVariantDto,
} from './dto/mock.dto';
import {
  CollectionActionDto,
  BankListQueryDto,
  BankTaskDto,
} from './dto/bank-task.dto';
import {
  CreateTrainingDto,
  BankSelectionDto,
  PickTasksDto,
  SaveAnswersDto,
} from './dto/training.dto';

const MAX_IMPORT_SIZE = 100 * 1024 * 1024;

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class BankController {
  constructor(
    private readonly bank: BankService,
    private readonly importer: BankImportService,
    private readonly trainings: TrainingsService,
    private readonly mocks: MockExamsService,
  ) {}

  // ── Банк ─────────────────────────────────────

  @Get('bank/exams')
  @Roles(Role.TEACHER, Role.STUDENT)
  exams() {
    return this.bank.exams();
  }

  @Get('teacher/bank/me')
  @Roles(Role.TEACHER)
  me(@CurrentUser() user: JwtPayload) {
    return this.bank.me(user.sub);
  }

  @Get('teacher/bank')
  @Roles(Role.TEACHER)
  list(@CurrentUser() user: JwtPayload, @Query() query: BankListQueryDto) {
    return this.bank.list(user.sub, query);
  }

  @Get('teacher/bank/counts')
  @Roles(Role.TEACHER)
  counts(
    @CurrentUser() user: JwtPayload,
    @Query('examCode') examCode = '',
    @Query('collectionId') collectionId?: string,
  ) {
    return this.bank.counts(user.sub, examCode, collectionId);
  }

  @Get('teacher/bank/collections')
  @Roles(Role.TEACHER)
  collections(@CurrentUser() user: JwtPayload) {
    return this.bank.collections(user.sub);
  }
  @Post('teacher/bank/collections/:id')
  @Roles(Role.TEACHER)
  action(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: CollectionActionDto,
  ) {
    return this.bank.action(user.sub, id, dto);
  }
  @Post('teacher/bank/:id/suggest')
  @Roles(Role.TEACHER)
  suggest(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.bank.suggest(user.sub, id);
  }

  @Post('teacher/bank')
  @Roles(Role.TEACHER)
  create(@CurrentUser() user: JwtPayload, @Body() dto: BankTaskDto) {
    return this.bank.create(user.sub, dto);
  }

  @Put('teacher/bank/:id')
  @Roles(Role.TEACHER)
  update(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: BankTaskDto,
  ) {
    return this.bank.update(user.sub, id, dto);
  }

  @Delete('teacher/bank/:id')
  @Roles(Role.TEACHER)
  remove(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.bank.remove(user.sub, id);
  }

  /** Импорт из Excel: ?target=base|own&dryRun=1 — сначала проверка, потом запись */
  @Post('teacher/bank/import')
  @Roles(Role.TEACHER)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        fileSize: MAX_IMPORT_SIZE,
        files: 1,
        fields: 2,
        fieldSize: 1024 * 1024,
        parts: 4,
      },
    }),
  )
  import(
    @CurrentUser() user: JwtPayload,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body('edits') edits?: string,
    @Body('title') title?: string,
    @Query('target') target = 'own',
    @Query('dryRun') dryRun = '0',
    @Query('examCode') examCode?: string,
  ) {
    if (!file) throw new BadRequestException('Файл не получен');
    if (target !== 'base' && target !== 'own') {
      throw new BadRequestException('target: base или own');
    }
    if (
      title !== undefined &&
      (typeof title !== 'string' || !title.trim() || title.length > 120)
    )
      throw new BadRequestException(
        'Укажите название сборника до 120 символов',
      );
    if (edits !== undefined && typeof edits !== 'string')
      throw new BadRequestException('Проверьте исправления');
    return this.importer.import(user.sub, file, {
      title: title?.trim() || 'Импорт из Excel',
      edits,
      target,
      dryRun: dryRun === '1' || dryRun === 'true',
      examCode: examCode || undefined,
    });
  }

  // ── Тренировки: преподаватель ────────────────

  @Post('teacher/trainings/repeat-plan')
  @Roles(Role.TEACHER)
  repeatPlan(@CurrentUser() user: JwtPayload, @Body() dto: BankSelectionDto) {
    return this.trainings.repeatPlan(user.sub, dto);
  }

  @Post('teacher/trainings/pick')
  @Roles(Role.TEACHER)
  pick(@CurrentUser() user: JwtPayload, @Body() dto: PickTasksDto) {
    return this.trainings.pick(user.sub, dto);
  }

  @Post('teacher/trainings')
  @Roles(Role.TEACHER)
  createTraining(
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateTrainingDto,
  ) {
    return this.trainings.create(user.sub, dto);
  }

  @Get('teacher/trainings')
  @Roles(Role.TEACHER)
  listForTeacher(
    @CurrentUser() user: JwtPayload,
    @Query('linkId') linkId?: string,
  ) {
    return this.trainings.listForTeacher(user.sub, linkId || undefined);
  }

  @Get('teacher/trainings/stats/:linkId')
  @Roles(Role.TEACHER)
  statsForTeacher(
    @CurrentUser() user: JwtPayload,
    @Param('linkId') linkId: string,
  ) {
    return this.trainings.statsForTeacher(user.sub, linkId);
  }

  @Get('teacher/trainings/:id')
  @Roles(Role.TEACHER)
  getForTeacher(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.trainings.getForTeacher(user.sub, id);
  }

  @Delete('teacher/trainings/:id')
  @Roles(Role.TEACHER)
  removeTraining(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.trainings.remove(user.sub, id);
  }

  // ── Пробники из банка ────────────────────────

  @Get('teacher/mock-variants')
  @Roles(Role.TEACHER)
  listVariants(
    @CurrentUser() user: JwtPayload,
    @Query('examCode') examCode?: string,
  ) {
    return this.mocks.listVariants(user.sub, examCode);
  }

  @Get('teacher/mock-variants/:id')
  @Roles(Role.TEACHER)
  getVariant(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.mocks.getVariant(user.sub, id);
  }

  @Post('teacher/mock-variants')
  @Roles(Role.TEACHER)
  createVariant(
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateMockVariantDto,
  ) {
    return this.mocks.createVariant(user.sub, dto);
  }

  @Patch('teacher/mock-variants/:id')
  @Roles(Role.TEACHER)
  updateVariant(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: UpdateMockVariantDto,
  ) {
    return this.mocks.updateVariant(user.sub, id, dto);
  }

  @Delete('teacher/mock-variants/:id')
  @Roles(Role.TEACHER)
  removeVariant(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.mocks.removeVariant(user.sub, id);
  }

  @Post('teacher/mock-exams')
  @Roles(Role.TEACHER)
  assignMock(@CurrentUser() user: JwtPayload, @Body() dto: AssignMockDto) {
    return this.mocks.assign(user.sub, dto);
  }

  // ── Тренировки: ученик ───────────────────────

  @Get('student/trainings')
  @Roles(Role.STUDENT)
  listForStudent(@CurrentUser() user: JwtPayload) {
    return this.trainings.listForStudent(user.sub);
  }

  @Get('student/trainings/stats')
  @Roles(Role.STUDENT)
  statsForStudent(@CurrentUser() user: JwtPayload) {
    return this.trainings.statsForStudent(user.sub);
  }

  @Get('student/trainings/:id')
  @Roles(Role.STUDENT)
  getForStudent(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.trainings.getForStudent(user.sub, id);
  }

  @Patch('student/trainings/:id/answers')
  @Roles(Role.STUDENT)
  saveAnswers(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: SaveAnswersDto,
  ) {
    return this.trainings.saveAnswers(user.sub, id, dto);
  }

  @Post('student/trainings/:id/submit')
  @Roles(Role.STUDENT)
  submit(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: SaveAnswersDto,
  ) {
    return this.trainings.submit(user.sub, id, dto);
  }
}
