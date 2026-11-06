import { SetMetadata } from '@nestjs/common';

export const ALLOW_PENDING_KEY = 'allowPendingTeacher';

/**
 * Маршрут доступен преподавателю, который ещё ждёт подтверждения
 * руководителя: например, заполнить свой профиль, пока его проверяют.
 */
export const AllowPending = () => SetMetadata(ALLOW_PENDING_KEY, true);
