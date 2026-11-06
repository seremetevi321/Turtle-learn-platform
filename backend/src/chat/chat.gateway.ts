import { AccessService } from '../common/access.service';
import { socketAuthMiddleware } from '../common/socket-auth';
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
import type { Namespace, Socket } from 'socket.io';
import { JwtPayload } from '../auth/jwt-payload.interface';
import { ChatRealtimeService, rooms } from './chat-realtime.service';
import { ConversationsService } from './conversations.service';
import { JoinConversationDto, SendMessageDto } from './dto/chat.dto';
import { WsAckExceptionFilter } from './ws-ack-exception.filter';

interface SocketData {
  user: JwtPayload;
  expiryTimer?: NodeJS.Timeout;
}

type ChatSocket = Socket<any, any, any, SocketData>;

/**
 * Валидация тел событий. Обычный ValidationPipe бросает HTTP-исключение,
 * которое в сокете превращается в безликое «Internal server error», —
 * здесь ошибки уходят клиенту понятным WsException.
 */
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

/** Не больше 20 сообщений за 10 секунд с одного подключения */
const RATE_WINDOW_MS = 10_000;
const RATE_MAX = 20;

/**
 * Шлюз чата.
 *
 * Что изменилось по сравнению с первой версией:
 * - токен проверяется в middleware ДО подключения, и клиент получает
 *   нормальный connect_error, а не молчаливый разрыв;
 * - сокет отключается, когда истекает access-токен: раньше он жил в комнате
 *   сколько угодно — и после выхода, и после архивации пары;
 * - тело сообщения валидируется DTO, частота ограничена;
 * - комнаты — это беседы (conv:<id>) и личная комната пользователя
 *   (user:<id>): один сокет на вкладку вместо сокета на каждый диалог.
 *
 * CORS задаётся адаптером в main.ts из конфигурации, а не здесь: декоратор
 * вычисляется при импорте, ещё до чтения .env.
 */
@WebSocketGateway({ namespace: '/chat' })
@UseFilters(new WsAckExceptionFilter())
export class ChatGateway implements OnGatewayInit, OnGatewayDisconnect {
  private readonly logger = new Logger(ChatGateway.name);

  /**
   * Метки отправки по пользователю, а не по подключению: иначе лимит
   * обходился бы открытием нескольких вкладок.
   */
  private readonly sentByUser = new Map<string, number[]>();

  @WebSocketServer()
  server: Namespace;

  constructor(
    private readonly conversations: ConversationsService,
    private readonly realtime: ChatRealtimeService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly access: AccessService,
  ) {}

  afterInit(server: Namespace) {
    this.realtime.attach(server);

    server.use(
      socketAuthMiddleware(
        this.jwt,
        this.config,
        this.access,
        (socket, user) => {
          void socket.join(rooms.user(user.sub));
        },
      ),
    );
  }

  handleDisconnect(socket: ChatSocket) {
    if (socket.data?.expiryTimer) clearTimeout(socket.data.expiryTimer);
  }

  @SubscribeMessage('join')
  @UsePipes(WS_VALIDATION)
  async join(
    @ConnectedSocket() socket: ChatSocket,
    @MessageBody() body: JoinConversationDto,
  ) {
    // Ошибку доступа отдаст WsAckExceptionFilter — ответом на этот запрос
    await this.conversations.assertMember(
      body.conversationId,
      socket.data.user.sub,
    );
    await socket.join(rooms.conversation(body.conversationId));
    return { ok: true };
  }

  @SubscribeMessage('leave')
  async leave(
    @ConnectedSocket() socket: ChatSocket,
    @MessageBody() body: JoinConversationDto,
  ) {
    if (typeof body?.conversationId === 'string') {
      await socket.leave(rooms.conversation(body.conversationId));
    }
    return { ok: true };
  }

  @SubscribeMessage('message')
  @UsePipes(WS_VALIDATION)
  async message(
    @ConnectedSocket() socket: ChatSocket,
    @MessageBody() dto: SendMessageDto,
  ) {
    this.assertRate(socket);

    const saved = await this.conversations.saveMessage(
      dto.conversationId,
      socket.data.user,
      dto,
    );

    this.realtime.toConversation(dto.conversationId, 'message', saved);
    // Счётчики и порядок списка у участников. Сообщение уже сохранено:
    // сбой рассылки не должен выглядеть для автора как ошибка отправки
    // (иначе он отправит ещё раз и получится дубль)
    try {
      for (const userId of await this.conversations.activeMemberIds(
        dto.conversationId,
      )) {
        this.realtime.toUser(userId, 'conversation:updated', {
          conversationId: dto.conversationId,
        });
      }
    } catch (error) {
      this.logger.error(
        `Рассылка обновления не удалась: ${(error as Error).message}`,
      );
    }
    return { ok: true, id: saved.id };
  }

  private assertRate(socket: ChatSocket) {
    const userId = socket.data.user.sub;
    const now = Date.now();
    const recent = (this.sentByUser.get(userId) ?? []).filter(
      (t) => now - t < RATE_WINDOW_MS,
    );
    if (recent.length >= RATE_MAX) {
      this.logger.warn(`Лимит сообщений: пользователь ${userId}`);
      throw new WsException(
        'Слишком много сообщений подряд — подождите несколько секунд',
      );
    }
    recent.push(now);
    this.sentByUser.set(userId, recent);
    // Память не растёт бесконечно: старые записи чистятся попутно
    if (this.sentByUser.size > 5000) {
      for (const [id, times] of this.sentByUser) {
        if (!times.some((t) => now - t < RATE_WINDOW_MS))
          this.sentByUser.delete(id);
      }
    }
  }
}
