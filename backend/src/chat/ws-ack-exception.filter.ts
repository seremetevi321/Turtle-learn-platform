import { ArgumentsHost, Catch, HttpException, Logger } from '@nestjs/common';
import { BaseWsExceptionFilter, WsException } from '@nestjs/websockets';
import type { Socket } from 'socket.io';

/**
 * Ошибки событий сокета — ответом на конкретный запрос.
 *
 * По умолчанию Nest шлёт ошибку отдельным событием `exception`, никак не
 * связанным с запросом. Клиент не мог понять, какой из одновременных
 * запросов упал: неудачный `join` выглядел как ошибка отправки сообщения,
 * пользователь отправлял повторно — и получался дубль.
 *
 * Теперь, если клиент ждёт подтверждения (ack), ошибка приходит в него:
 * `{ ok: false, error }`. Текст отдаём только у ожидаемых ошибок (нет доступа,
 * не прошла проверка) — внутренние, например из базы, наружу не уходят.
 */
@Catch()
export class WsAckExceptionFilter extends BaseWsExceptionFilter {
  private readonly logger = new Logger('ChatWs');

  catch(exception: unknown, host: ArgumentsHost) {
    // Аргументы обработчика события: [сокет, данные, ack]
    const [client, , ack] = host.getArgs<[Socket, unknown, unknown]>();
    const message = this.messageOf(exception);

    if (typeof ack === 'function') {
      ack({ ok: false, error: message });
      return;
    }
    client?.emit('exception', { status: 'error', message });
  }

  private messageOf(exception: unknown): string {
    if (exception instanceof WsException) {
      const error = exception.getError();
      return typeof error === 'string'
        ? error
        : ((error as { message?: string }).message ?? 'Ошибка');
    }
    if (exception instanceof HttpException) {
      const response = exception.getResponse();
      const message =
        typeof response === 'string'
          ? response
          : (response as { message?: string | string[] }).message;
      return Array.isArray(message)
        ? message.join('; ')
        : (message ?? exception.message);
    }
    this.logger.error(
      exception instanceof Error ? exception.stack : String(exception),
    );
    return 'Что-то пошло не так — попробуйте ещё раз';
  }
}
