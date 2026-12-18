import { Injectable } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';

export type TSession = {
  /** The passkey that signed in; the session dies with it. */
  passkeyId: string;
  /** Expiry, seconds since the epoch. */
  exp: number;
};

/** How long a sign-in lasts. */
export const SESSION_SECONDS = 12 * 60 * 60;

const encode = (value: string) => Buffer.from(value).toString('base64url');

const sign = (payload: string, secret: string) =>
  createHmac('sha256', secret).update(payload).digest('base64url');

/**
 * Compact signed session tokens: base64url(JSON payload) + "." + HMAC-SHA256.
 * Stateless; the guard also checks that the passkey still exists.
 */
@Injectable()
export class SessionService {
  issue(
    passkeyId: string,
    secret: string,
    now = Date.now(),
  ): { token: string; expiresAt: string } {
    const exp = Math.floor(now / 1000) + SESSION_SECONDS;
    const payload = encode(JSON.stringify({ passkeyId, exp }));
    return {
      token: `${payload}.${sign(payload, secret)}`,
      expiresAt: new Date(exp * 1000).toISOString(),
    };
  }

  /** The session in a valid, unexpired token, or null. */
  verify(token: string, secret: string, now = Date.now()): TSession | null {
    const [payload, signature, extra] = token.split('.');
    if (!payload || !signature || extra !== undefined) return null;

    const expected = Buffer.from(sign(payload, secret));
    const given = Buffer.from(signature);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
      return null;
    }

    try {
      const parsed: unknown = JSON.parse(
        Buffer.from(payload, 'base64url').toString('utf8'),
      );
      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        typeof (parsed as TSession).passkeyId !== 'string' ||
        typeof (parsed as TSession).exp !== 'number'
      ) {
        return null;
      }
      const session = parsed as TSession;
      return session.exp * 1000 > now ? session : null;
    } catch {
      return null;
    }
  }
}
