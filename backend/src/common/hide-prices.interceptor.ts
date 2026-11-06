import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { Observable, map } from 'rxjs';
import { Role } from '@prisma/client';
import type { JwtPayload } from '../auth/jwt-payload.interface';

/** Сколько платит ученик и как считается доля преподавателя — дело руководителя */
const CENTER_ONLY = [
  'pricePerLesson',
  'chargeAmount',
  'teacherPayType',
  'teacherPayValue',
];
/** Сколько получает преподаватель — видит он сам, но не ученик */
const NOT_FOR_STUDENTS = ['teacherPayAmount', 'ratePerLesson', 'paidAmount'];

export function deepOmit(value: unknown, keys: Set<string>): unknown {
  if (Array.isArray(value)) return value.map((v) => deepOmit(v, keys));
  if (
    value &&
    typeof value === 'object' &&
    Object.getPrototypeOf(value) === Object.prototype
  ) {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      if (!keys.has(key)) out[key] = deepOmit(item, keys);
    }
    return out;
  }
  return value;
}

/**
 * Цены центра не уходят из кабинета руководителя.
 *
 * Пары и занятия попадают в десятки ответов (расписание, ученики, чаты) —
 * выбирать поля в каждом запросе вручную ненадёжно: один забытый include,
 * и преподаватель видит, сколько ученик платит центру. Поэтому поля
 * вырезаются из любого ответа, кроме маршрутов /admin.
 */
@Injectable()
export class HidePricesInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: JwtPayload }>();
    if (request.path.startsWith('/admin')) return next.handle();

    const keys = new Set(
      request.user?.role === Role.TEACHER
        ? CENTER_ONLY
        : [...CENTER_ONLY, ...NOT_FOR_STUDENTS],
    );
    return next.handle().pipe(map((data) => deepOmit(data, keys)));
  }
}
