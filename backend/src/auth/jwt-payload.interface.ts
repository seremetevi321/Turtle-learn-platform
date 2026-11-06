import { Role } from '@prisma/client';

export interface JwtPayload {
  sub: string; // userId
  role: Role;
  email: string | null;
}
