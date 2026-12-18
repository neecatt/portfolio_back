import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import { PrismaService } from 'src/prisma/prisma.service';
import { requireAuthConfig } from './auth.config';
import { SessionService, TSession } from './session.service';

export type TAdminRequest = Request & { adminSession?: TSession };

/** The bearer token in the Authorization header, or null. */
export const bearerToken = (request: Request): string | null => {
  const header = request.headers.authorization;
  if (typeof header !== 'string') return null;
  const [scheme, token] = header.split(' ');
  return scheme?.toLowerCase() === 'bearer' && token ? token : null;
};

/**
 * Lets a request through only with a valid admin session whose passkey still
 * exists. Fails closed: without the auth config every guarded route is a 503.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    private readonly sessions: SessionService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const config = requireAuthConfig();
    const request = context.switchToHttp().getRequest<TAdminRequest>();
    const token = bearerToken(request);
    const session = token
      ? this.sessions.verify(token, config.sessionSecret)
      : null;
    if (!session) {
      throw new UnauthorizedException('Sign in to the admin to do this.');
    }
    const passkey = await this.prisma.adminPasskey.findUnique({
      where: { id: session.passkeyId },
      select: { id: true },
    });
    if (!passkey) {
      throw new UnauthorizedException(
        'That passkey was removed. Sign in again.',
      );
    }
    request.adminSession = session;
    return true;
  }
}
