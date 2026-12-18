import { Logger, UseFilters, UsePipes, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import { Prisma, Role, TeacherStatus } from '@prisma/client';
import type { Namespace, Socket } from 'socket.io';
import { AccessService } from '../common/access.service';
import { UploadOwnershipService } from '../common/upload-ownership.service';
import { AuthedSocketData, socketAuthMiddleware } from '../common/socket-auth';
import { PrismaService } from '../prisma/prisma.service';
import { WsAckExceptionFilter } from '../chat/ws-ack-exception.filter';
import { signUploadUrl } from '../uploads/signed-url';
import { BoardsService } from './boards.service';
import { BoardSyncService } from './board-sync.service';
import { MAX_ELEMENTS_PER_UPDATE } from './board-elements';
import {
  BoardPaperDto,
  BoardCursorDto,
  BoardFileDto,
  BoardRoomDto,
} from './dto/boards.dto';

interface BoardSocketData extends AuthedSocketData {
  name?: string;
  /** Открытые доски: id → можно ли править и когда это проверено */
  boards?: Map<string, { readOnly: boolean; checkedAt: number }>;
  /** Метки последних событий для ограничения частоты */
  updates?: number[];
  lastCursorAt?: number;
}

type BoardSocket = Socket<any, any, any, BoardSocketData>;

const paperSelect = {
  paper: true,
  paperRevision: true,
  backgroundColor: true,
  gridColor: true,
  gridOpacity: true,
} as const;

const WS_VALIDATION = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  exceptionFactory: (errors) =>
    new WsException(
      errors.flatMap((e) => Object.values(e.constraints ?? {})).join('; ') ||
        'Некорректные данные',
    ),
});

const room = (boardId: string) => `board:${boardId}`;

/** Правок — не больше 40 в секунду с подключения, курсор — раз в 30 мс */
const UPDATE_WINDOW_MS = 1000;
const UPDATE_MAX = 40;
const CURSOR_MIN_INTERVAL_MS = 30;
/** Как часто перепроверять, что доску всё ещё можно править */
const RECHECK_MS = 15_000;

/** Цвет курсора собеседника — постоянный для каждого пользователя */
const CURSOR_COLORS = [
  '#3B4EDB',
  '#16A06A',
  '#DC3B4B',
  '#E08A00',
  '#8B3BDB',
  '#0E8FA8',
];
function colorFor(userId: string) {
  let hash = 0;
  for (const ch of userId) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  return CURSOR_COLORS[Math.abs(hash) % CURSOR_COLORS.length];
}

/**
 * Совместная доска в реальном времени.
 *
 * Сервер здесь почти только пересылает: правки (изменённые элементы)
 * сливаются в памяти и раз в пару секунд пишутся в базу, курсоры
 * пересылаются «на лету» и нигде не хранятся.
 */
@WebSocketGateway({ namespace: '/board' })
@UseFilters(new WsAckExceptionFilter())
export class BoardsGateway implements OnGatewayInit, OnGatewayDisconnect {
  private readonly logger = new Logger(BoardsGateway.name);

  @WebSocketServer()
  server: Namespace;

  constructor(
    private readonly boards: BoardsService,
    private readonly sync: BoardSyncService,
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly uploads: UploadOwnershipService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  afterInit(server: Namespace) {
    server.use(socketAuthMiddleware(this.jwt, this.config, this.access));
  }

  async handleDisconnect(socket: BoardSocket) {
    if (socket.data?.expiryTimer) clearTimeout(socket.data.expiryTimer);
    for (const boardId of socket.data?.boards?.keys() ?? []) {
      await this.leaveRoom(socket, boardId);
    }
  }

  private async displayName(socket: BoardSocket) {
    if (socket.data.name) return socket.data.name;
    const user = await this.prisma.user.findUnique({
      where: { id: socket.data.user.sub },
      select: {
        teacherProfile: { select: { fullName: true } },
        studentProfile: { select: { fullName: true } },
      },
    });
    socket.data.name =
      user?.teacherProfile?.fullName ??
      user?.studentProfile?.fullName ??
      'Участник';
    return socket.data.name;
  }

  private async leaveRoom(socket: BoardSocket, boardId: string) {
    socket.data.boards?.delete(boardId);
    await socket.leave(room(boardId));
    socket
      .to(room(boardId))
      .emit('board:left', { userId: socket.data.user.sub });
    // Последний участник вышел — доска сохраняется и выгружается из памяти
    if (!this.server.adapter.rooms.get(room(boardId))?.size) {
      await this.sync.release(boardId);
    }
  }

  @SubscribeMessage('board:join')
  @UsePipes(WS_VALIDATION)
  async join(
    @ConnectedSocket() socket: BoardSocket,
    @MessageBody() dto: BoardRoomDto,
  ) {
    const { readOnly } = await this.boards.boardAccess(
      socket.data.user,
      dto.boardId,
    );
    socket.data.boards ??= new Map();
    socket.data.boards.set(dto.boardId, { readOnly, checkedAt: Date.now() });
    await socket.join(room(dto.boardId));
    await this.displayName(socket);
    // Сцена отдаётся уже после входа в комнату: правки, сделанные позже,
    // придут событиями, и ничего не потеряется между загрузкой и входом
    const scene = await this.sync.snapshot(dto.boardId);
    const paper = await this.prisma.board.findUniqueOrThrow({
      where: { id: dto.boardId },
      select: paperSelect,
    });
    return {
      ok: true,
      readOnly,
      ...paper,
      elements: scene.elements,
      files: Object.entries(scene.files).map(([id, f]) => ({
        id,
        url: signUploadUrl(f.url),
        mimeType: f.mimeType,
      })),
    };
  }

  @SubscribeMessage('board:leave')
  @UsePipes(WS_VALIDATION)
  async leave(
    @ConnectedSocket() socket: BoardSocket,
    @MessageBody() dto: BoardRoomDto,
  ) {
    if (socket.data.boards?.has(dto.boardId))
      await this.leaveRoom(socket, dto.boardId);
    return { ok: true };
  }

  /** Можно ли сейчас править эту доску — с повторной проверкой допуска */
  private async assertCanEdit(socket: BoardSocket, boardId: string) {
    const opened = socket.data.boards?.get(boardId);
    if (!opened) throw new WsException('Сначала откройте доску');
    // Пара могла уйти в архив, пока доска открыта: права перепроверяются
    // не реже раза в RECHECK_MS, а не только при входе
    if (Date.now() - opened.checkedAt > RECHECK_MS) {
      const { readOnly } = await this.boards.boardAccess(
        socket.data.user,
        boardId,
      );
      opened.readOnly = readOnly;
      opened.checkedAt = Date.now();
    }
    if (opened.readOnly) throw new WsException('Доска только для чтения');
    // Уволенного преподавателя отключаем сразу, а не через 15 минут, когда
    // истечёт токен (статус кэшируется на 30 секунд, при увольнении сбрасывается)
    if (
      socket.data.user.role === Role.TEACHER &&
      (await this.access.teacherStatus(socket.data.user.sub)) !==
        TeacherStatus.APPROVED
    ) {
      socket.disconnect(true);
      throw new WsException('Доступ закрыт');
    }
  }

  private allowUpdate(socket: BoardSocket) {
    const now = Date.now();
    const recent = (socket.data.updates ?? []).filter(
      (t) => now - t < UPDATE_WINDOW_MS,
    );
    if (recent.length >= UPDATE_MAX) return false;
    recent.push(now);
    socket.data.updates = recent;
    return true;
  }

  /**
   * Изменённые элементы. Тело проверяется вручную, а не DTO: элемент
   * Excalidraw — это произвольный объект, его форму проверяет sanitizeElement.
   */
  @SubscribeMessage('board:update')
  async update(
    @ConnectedSocket() socket: BoardSocket,
    @MessageBody() body: { boardId?: unknown; elements?: unknown },
  ) {
    const boardId = typeof body?.boardId === 'string' ? body.boardId : '';
    if (
      !Array.isArray(body?.elements) ||
      body.elements.length > MAX_ELEMENTS_PER_UPDATE
    ) {
      throw new WsException('Некорректные данные');
    }
    await this.assertCanEdit(socket, boardId);
    if (!this.allowUpdate(socket)) return { ok: false, error: 'Слишком часто' };
    const accepted = await this.sync.apply(boardId, body.elements);
    if (accepted.length) {
      socket.to(room(boardId)).emit('board:update', { elements: accepted });
    }
    return { ok: true };
  }

  @SubscribeMessage('board:paper')
  @UsePipes(WS_VALIDATION)
  async setPaper(
    @ConnectedSocket() socket: BoardSocket,
    @MessageBody() dto: BoardPaperDto,
  ) {
    await this.assertCanEdit(socket, dto.boardId);
    if (!this.allowUpdate(socket)) throw new WsException('Слишком часто');
    const where = { id: dto.boardId, link: { status: 'ACTIVE' as const } };
    try {
      const changed = await this.prisma.board.update({
        where: { ...where, paperRevision: dto.expectedRevision },
        data: {
          paper: dto.paper,
          backgroundColor: dto.backgroundColor,
          gridColor: dto.gridColor,
          gridOpacity: dto.gridOpacity,
          paperRevision: { increment: 1 },
        },
        select: { id: true, ...paperSelect },
      });
      socket.to(room(dto.boardId)).emit('board:paper', changed);
      return { ok: true, ...changed };
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== 'P2025'
      )
        throw error;
      const current = await this.prisma.board.findUnique({
        where,
        select: paperSelect,
      });
      if (!current) throw new WsException('Доска недоступна для изменений');
      return { ok: true, conflict: true, ...current };
    }
  }

  @SubscribeMessage('board:cursor')
  @UsePipes(WS_VALIDATION)
  cursor(
    @ConnectedSocket() socket: BoardSocket,
    @MessageBody() dto: BoardCursorDto,
  ) {
    if (!socket.data.boards?.has(dto.boardId)) return;
    const now = Date.now();
    if (now - (socket.data.lastCursorAt ?? 0) < CURSOR_MIN_INTERVAL_MS) return;
    socket.data.lastCursorAt = now;
    // volatile: потерянная позиция курсора не важна, следующая придёт следом
    socket.to(room(dto.boardId)).volatile.emit('board:cursor', {
      userId: socket.data.user.sub,
      name: socket.data.name ?? 'Участник',
      color: colorFor(socket.data.user.sub),
      x: dto.x,
      y: dto.y,
      tool: dto.tool ?? 'pointer',
    });
  }

  /** Картинка на доске: файл уже загружен через /uploads, здесь — его адрес */
  @SubscribeMessage('board:file')
  @UsePipes(WS_VALIDATION)
  async file(
    @ConnectedSocket() socket: BoardSocket,
    @MessageBody() dto: BoardFileDto,
  ) {
    await this.assertCanEdit(socket, dto.boardId);
    await this.uploads.assertOwned(socket.data.user.sub, [dto.url]);
    const added = await this.sync.addFile(dto.boardId, dto.fileId, {
      url: dto.url,
      mimeType: dto.mimeType,
    });
    if (added) {
      socket.to(room(dto.boardId)).emit('board:file', {
        id: dto.fileId,
        url: signUploadUrl(dto.url),
        mimeType: dto.mimeType,
      });
    }
    return { ok: true };
  }
}
