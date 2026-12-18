import { ExecutionContext, HttpException } from '@nestjs/common';
import {
  AUTH_RATE_LIMIT,
  AUTH_RATE_WINDOW_MS,
  AuthRateLimitGuard,
} from './rate-limit.guard';

const contextFor = (ip: string) =>
  ({
    switchToHttp: () => ({ getRequest: () => ({ ip }) }),
  } as unknown as ExecutionContext);

describe('AuthRateLimitGuard', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('allows the limit, then refuses with 429 until the window resets', () => {
    jest.useFakeTimers({ now: 0 });
    const guard = new AuthRateLimitGuard();
    for (let i = 0; i < AUTH_RATE_LIMIT; i += 1) {
      expect(guard.canActivate(contextFor('1.1.1.1'))).toBe(true);
    }
    try {
      guard.canActivate(contextFor('1.1.1.1'));
      throw new Error('expected a 429');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(429);
    }

    jest.setSystemTime(AUTH_RATE_WINDOW_MS + 1);
    expect(guard.canActivate(contextFor('1.1.1.1'))).toBe(true);
  });

  it('counts each address separately', () => {
    const guard = new AuthRateLimitGuard();
    for (let i = 0; i < AUTH_RATE_LIMIT; i += 1) {
      guard.canActivate(contextFor('1.1.1.1'));
    }
    expect(guard.canActivate(contextFor('2.2.2.2'))).toBe(true);
  });
});
