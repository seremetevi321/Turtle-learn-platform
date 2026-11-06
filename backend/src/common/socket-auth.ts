import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Role, TeacherStatus } from '@prisma/client';
import type { Socket } from 'socket.io';
import { JwtPayload } from '../auth/jwt-payload.interface';
import { AccessService } from './access.service';

export interface AuthedSocketData {
  user: JwtPayload;
  expiryTimer?: NodeJS.Timeout;
}

/**
 * Проверка токена при подключении сокета — общая для чата и доски.
 *
 * - токен проверяется ДО подключения: клиент получает понятный
 *   connect_error 'unauthorized', а не молчаливый разрыв;
 * - неподтверждённый или уволенный преподаватель не подключается;
 * - сокет закрывается, когда истекает access-токен: клиент переподключится
 *   со свежим. Без этого сокет жил бы и после выхода из аккаунта.
 */
export function socketAuthMiddleware(
  jwt: JwtService,
  config: ConfigService,
  access: AccessService,
  onAuthed?: (socket: Socket, user: JwtPayload) => void,
) {
  return async (socket: Socket, next: (err?: Error) => void) => {
    try {
      const raw =
        socket.handshake.auth?.token ??
        socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, '');
      if (!raw || typeof raw !== 'string') throw new Error('no token');

      const payload = jwt.verify<JwtPayload & { exp: number; typ?: string }>(
        raw,
        { secret: config.getOrThrow<string>('JWT_ACCESS_SECRET') },
      );
      // refresh-токен подписан другим секретом, но проверим и тип явно
      if (payload.typ !== 'access') throw new Error('wrong token type');
      if (
        payload.role === Role.TEACHER &&
        (await access.teacherStatus(payload.sub)) !== TeacherStatus.APPROVED
      )
        throw new Error('teacher not approved');

      const user = {
        sub: payload.sub,
        role: payload.role,
        email: payload.email,
      };
      const data = socket.data as AuthedSocketData;
      data.user = user;

      const msLeft = payload.exp * 1000 - Date.now();
      // setTimeout не умеет задержки длиннее ~24,8 суток: большее значение
      // срабатывает сразу, и сокет рвался бы в цикле. Ограничиваем сверху.
      data.expiryTimer = setTimeout(
        () => socket.disconnect(true),
        Math.min(Math.max(msLeft, 0), 2 ** 31 - 1),
      );

      onAuthed?.(socket, user);
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  };
}
