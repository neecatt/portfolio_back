import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Request } from 'express';

/** Sign-in requests allowed per client address per window. */
export const AUTH_RATE_LIMIT = 20;
export const AUTH_RATE_WINDOW_MS = 60 * 1000;
/** Past this many tracked addresses, expired entries are swept. */
const SWEEP_AT = 5000;

type TWindow = { count: number; resetAt: number };

/**
 * A small fixed-window limit on the public /auth ceremony routes, per client
 * address. In memory, so it is per instance; enough for one Railway service.
 * Behind a proxy, set TRUST_PROXY_HOPS so request.ip is the client's address.
 */
@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  private readonly windows = new Map<string, TWindow>();

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const key = request.ip ?? 'unknown';
    const now = Date.now();

    if (this.windows.size > SWEEP_AT) {
      for (const [address, window] of this.windows) {
        if (window.resetAt <= now) this.windows.delete(address);
      }
    }

    const window = this.windows.get(key);
    if (!window || window.resetAt <= now) {
      this.windows.set(key, { count: 1, resetAt: now + AUTH_RATE_WINDOW_MS });
      return true;
    }
    window.count += 1;
    if (window.count > AUTH_RATE_LIMIT) {
      throw new HttpException(
        'Too many sign-in attempts. Wait a minute and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
