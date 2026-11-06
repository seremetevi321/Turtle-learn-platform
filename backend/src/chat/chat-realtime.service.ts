import { Injectable } from '@nestjs/common';
import type { Namespace } from 'socket.io';

/** Имена комнат socket.io — в одном месте, чтобы не разъехались */
export const rooms = {
  /** Личная комната пользователя: все его вкладки, для счётчиков и списка */
  user: (userId: string) => `user:${userId}`,
  /** Комната открытой беседы: сюда приходят новые сообщения */
  conversation: (conversationId: string) => `conv:${conversationId}`,
};

/**
 * Мост между доменной логикой чата и сокетами.
 *
 * Шлюз владеет сервером socket.io, а сервису бесед нужно им пользоваться:
 * выгнать исключённого участника из комнаты, сообщить о новой группе.
 * Прямая зависимость сервиса от шлюза дала бы цикл (шлюз сам зависит от
 * сервиса), поэтому шлюз при старте кладёт сюда ссылку на сервер.
 */
@Injectable()
export class ChatRealtimeService {
  private server: Namespace | null = null;

  attach(server: Namespace) {
    this.server = server;
  }

  /** Событие во все вкладки пользователя */
  toUser(userId: string, event: string, payload: unknown) {
    this.server?.to(rooms.user(userId)).emit(event, payload);
  }

  /** Событие всем, кто держит беседу открытой */
  toConversation(conversationId: string, event: string, payload: unknown) {
    this.server?.to(rooms.conversation(conversationId)).emit(event, payload);
  }

  /**
   * Выкинуть пользователя из комнаты беседы во всех его вкладках.
   * Без этого исключённый из группы продолжал бы получать сообщения,
   * пока не закроет вкладку: проверка доступа была только при входе.
   */
  evict(userId: string, conversationId: string) {
    this.server
      ?.in(rooms.user(userId))
      .socketsLeave(rooms.conversation(conversationId));
    this.toUser(userId, 'conversation:removed', { conversationId });
  }

  /** Закрыть все подключения пользователя — например, уволенного преподавателя */
  disconnectUser(userId: string) {
    this.server?.in(rooms.user(userId)).disconnectSockets(true);
  }
}
