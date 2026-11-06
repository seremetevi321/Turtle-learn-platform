import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { JwtPayload } from '../jwt-payload.interface';
import { AccessService } from '../../common/access.service';

/** Кабинет руководителя: только для руководителя (ставится после JwtAuthGuard) */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly access: AccessService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const user = context.switchToHttp().getRequest().user as
      JwtPayload | undefined;
    if (!user || !(await this.access.isAdmin(user.sub))) {
      throw new ForbiddenException('Раздел только для руководителя');
    }
    return true;
  }
}
