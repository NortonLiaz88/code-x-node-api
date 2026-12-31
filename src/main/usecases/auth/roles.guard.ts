import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';
import { assertCurrentSession } from './current-session';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

// Runs after AuthGuard, which puts the verified token in request.user. An
// admin's session is read again on every admin route: the token lives for an
// hour, and these routes can change any account.
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private prisma: PrismaClientService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!roles?.length) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const role = request.user?.payload?.role;

    if (!roles.includes(role)) {
      throw new ForbiddenException();
    }
    await assertCurrentSession(this.prisma, request.user);
    return true;
  }
}
