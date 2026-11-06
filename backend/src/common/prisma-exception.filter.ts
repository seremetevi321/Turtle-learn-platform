import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';

/**
 * Перевод ошибок Prisma в понятные HTTP-ответы.
 *
 * Без этого фильтра любая ошибка базы превращалась в «500 Internal server
 * error»: гонка при регистрации, ссылка на несуществующий урок, запрос
 * удалённой записи. Клиент не мог отличить «так нельзя» от «сервер упал»,
 * а мы — найти настоящие падения среди шума.
 */
@Catch(Prisma.PrismaClientKnownRequestError, Prisma.PrismaClientValidationError)
export class PrismaExceptionFilter
  extends BaseExceptionFilter
  implements ExceptionFilter
{
  private readonly logger = new Logger('Prisma');

  catch(
    exception:
      Prisma.PrismaClientKnownRequestError | Prisma.PrismaClientValidationError,
    host: ArgumentsHost,
  ) {
    // Глобальные фильтры к шлюзам WebSocket не применяются, но на всякий
    // случай не пытаемся отвечать HTTP-ответом в чужом контексте
    if (host.getType() !== 'http') {
      this.logger.error(exception.message);
      return;
    }

    const response = host.switchToHttp().getResponse<Response>();

    if (exception instanceof Prisma.PrismaClientValidationError) {
      // Значит, до базы дошёл запрос, который не отсёк ValidationPipe, — это наш баг
      this.logger.error(exception.message);
      return this.send(
        response,
        HttpStatus.BAD_REQUEST,
        'Некорректные данные запроса',
      );
    }

    switch (exception.code) {
      case 'P2002': // нарушение уникальности
        return this.send(
          response,
          HttpStatus.CONFLICT,
          'Такая запись уже существует',
        );
      case 'P2003': // внешний ключ: ссылка на несуществующую запись
        return this.send(
          response,
          HttpStatus.BAD_REQUEST,
          'Связанная запись не найдена — возможно, её удалили',
        );
      case 'P2025': // запись для update/delete/findUniqueOrThrow не найдена
        return this.send(response, HttpStatus.NOT_FOUND, 'Запись не найдена');
      case 'P2000': // значение длиннее колонки
        return this.send(
          response,
          HttpStatus.BAD_REQUEST,
          'Слишком длинное значение',
        );
      default:
        this.logger.error(`${exception.code}: ${exception.message}`);
        return this.send(
          response,
          HttpStatus.INTERNAL_SERVER_ERROR,
          'Ошибка базы данных',
        );
    }
  }

  private send(response: Response, status: number, message: string) {
    response.status(status).json({ statusCode: status, message });
  }
}
