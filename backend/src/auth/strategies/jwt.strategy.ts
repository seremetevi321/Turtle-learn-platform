import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { JwtPayload } from '../jwt-payload.interface';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
    });
  }

  // Возвращённый объект попадает в request.user
  validate(payload: JwtPayload & { typ?: string }): JwtPayload {
    // Refresh-токен сюда не пройдёт и так — он подписан другим секретом,
    // но проверка типа страхует на случай ошибки в настройке секретов
    if (payload.typ !== 'access') {
      throw new UnauthorizedException();
    }
    return { sub: payload.sub, role: payload.role, email: payload.email };
  }
}
