import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role, TeacherStatus } from '@prisma/client';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { ALLOW_PENDING_KEY } from '../decorators/allow-pending.decorator';
import { JwtPayload } from '../jwt-payload.interface';
import { AccessService } from '../../common/access.service';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly access: AccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const requiredRoles = this.reflector.getAllAndOverride<Role[]>(
      ROLES_KEY,
      targets,
    );
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user as JwtPayload | undefined;

    if (!user || !requiredRoles.includes(user.role)) {
      throw new ForbiddenException('Недостаточно прав для этого действия');
    }

    // Преподаватель работает, только если руководитель его подтвердил.
    // Проверяется на каждом запросе, а не только при входе: уволенный
    // теряет доступ сразу, не дожидаясь, пока истечёт его токен.
    if (user.role === Role.TEACHER) {
      const status = await this.access.teacherStatus(user.sub);
      if (status === TeacherStatus.DISMISSED) {
        throw new ForbiddenException(
          'Доступ закрыт — обратитесь к руководителю',
        );
      }
      if (
        status === TeacherStatus.PENDING &&
        !this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_KEY, targets)
      ) {
        throw new ForbiddenException('Аккаунт ждёт подтверждения руководителя');
      }
    }
    return true;
  }
}
