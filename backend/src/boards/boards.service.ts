import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LinkStatus, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProfileResolverService } from '../common/profile-resolver.service';
import { lockKey } from '../common/advisory-lock';
import { JwtPayload } from '../auth/jwt-payload.interface';
import { BoardSyncService } from './board-sync.service';

type Viewer = Pick<JwtPayload, 'sub' | 'role'>;

const MAX_BOARDS_PER_PAIR = 50;

/**
 * Доски пары преподаватель–ученик. Доступ — как к чату пары: только эти
 * двое; после ухода ученика доска остаётся, но только для чтения.
 */
@Injectable()
export class BoardsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfileResolverService,
    private readonly sync: BoardSyncService,
  ) {}

  /** Пара, если пользователь в ней участвует; readOnly — пара в архиве */
  async linkAccess(user: Viewer, linkId: string) {
    const profileId = await this.profiles.getParticipantProfileId(user);
    const link = await this.profiles.assertLinkParticipant(linkId, profileId, {
      allowArchived: true,
    });
    return { link, readOnly: link.status === LinkStatus.ARCHIVED };
  }

  async boardAccess(user: Viewer, boardId: string) {
    const board = await this.prisma.board.findUnique({
      where: { id: boardId },
      select: { id: true, linkId: true, title: true, isMain: true },
    });
    if (!board) throw new NotFoundException('Доска не найдена');
    const { link, readOnly } = await this.linkAccess(user, board.linkId);
    return { board, link, readOnly };
  }

  async list(user: Viewer, linkId: string) {
    await this.linkAccess(user, linkId);
    return this.prisma.board.findMany({
      where: { linkId },
      select: {
        id: true,
        title: true,
        isMain: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: [{ isMain: 'desc' }, { updatedAt: 'desc' }],
    });
  }

  /**
   * Тетрадь пары: создаётся при первом открытии. Блокировка — чтобы
   * преподаватель и ученик, открыв её одновременно, не завели две.
   */
  async main(user: Viewer, linkId: string) {
    const { readOnly } = await this.linkAccess(user, linkId);
    const existing = await this.prisma.board.findFirst({
      where: { linkId, isMain: true },
      select: { id: true },
    });
    if (existing) return existing;
    if (readOnly) throw new NotFoundException('У этой пары не было доски');
    return this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `board-main:${linkId}`);
      const again = await tx.board.findFirst({
        where: { linkId, isMain: true },
        select: { id: true },
      });
      if (again) return again;
      return tx.board.create({
        data: { linkId, title: 'Тетрадь', isMain: true, paper: 'grid' },
        select: { id: true },
      });
    });
  }

  async create(user: Viewer, linkId: string, title: string) {
    const { readOnly } = await this.linkAccess(user, linkId);
    if (readOnly) {
      throw new ForbiddenException(
        'Занятия завершены — доски только для чтения',
      );
    }
    const count = await this.prisma.board.count({ where: { linkId } });
    if (count >= MAX_BOARDS_PER_PAIR) {
      throw new BadRequestException(
        `У пары уже ${MAX_BOARDS_PER_PAIR} досок — удалите ненужные`,
      );
    }
    return this.prisma.board.create({
      data: { linkId, title },
      select: { id: true, title: true, isMain: true, updatedAt: true },
    });
  }

  async get(user: Viewer, boardId: string) {
    const { board, link, readOnly } = await this.boardAccess(user, boardId);
    const pair = await this.prisma.teacherStudentLink.findUnique({
      where: { id: link.id },
      select: {
        teacher: { select: { fullName: true } },
        student: { select: { fullName: true } },
      },
    });
    return {
      ...board,
      readOnly,
      // Собеседник — чтобы подписать доску в шапке
      partnerName:
        user.role === Role.TEACHER
          ? pair?.student.fullName
          : pair?.teacher.fullName,
      // Сама сцена приходит при входе в комнату (board:join)
    };
  }

  private async teacherOnly(user: Viewer, boardId: string) {
    if (user.role !== Role.TEACHER) {
      throw new ForbiddenException('Это может сделать только преподаватель');
    }
    const access = await this.boardAccess(user, boardId);
    if (access.readOnly) {
      throw new ForbiddenException(
        'Занятия завершены — доски только для чтения',
      );
    }
    return access;
  }

  async rename(user: Viewer, boardId: string, title: string) {
    await this.teacherOnly(user, boardId);
    await this.prisma.board.update({ where: { id: boardId }, data: { title } });
    return { ok: true };
  }

  async remove(user: Viewer, boardId: string) {
    const { board } = await this.teacherOnly(user, boardId);
    if (board.isMain) {
      throw new BadRequestException(
        'Тетрадь пары удалить нельзя — её можно очистить',
      );
    }
    this.sync.forget(boardId);
    await this.prisma.board.delete({ where: { id: boardId } });
    return { ok: true };
  }
}
