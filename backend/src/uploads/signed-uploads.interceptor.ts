import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { Observable, map } from 'rxjs';
import {
  deepMapUploadUrls,
  signUploadUrl,
  stripUploadSignature,
} from './signed-url';

/**
 * Глобальный перехватчик подписанных ссылок (см. signed-url.ts).
 *
 * Вход: если клиент прислал обратно подписанную ссылку (например, вложение
 * к ДЗ, полученное от /uploads), подпись срезается до валидации — в базу
 * попадает чистый путь, у которого нет срока годности.
 *
 * Выход: все пути `/uploads/...` в ответе получают свежую подпись.
 * Сервисы об этом не знают и продолжают работать с чистыми путями.
 */
@Injectable()
export class SignedUploadsInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();

    const request = context.switchToHttp().getRequest<Request>();
    if (request.body && typeof request.body === 'object') {
      request.body = deepMapUploadUrls(request.body, stripUploadSignature);
    }

    return next
      .handle()
      .pipe(map((data) => deepMapUploadUrls(data, (s) => signUploadUrl(s))));
  }
}
