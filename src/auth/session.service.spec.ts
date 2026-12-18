import { readAuthConfig } from './auth.config';
import { SESSION_SECONDS, SessionService } from './session.service';

const SECRET = 'a'.repeat(32);

describe('SessionService', () => {
  const sessions = new SessionService();
  const now = Date.UTC(2026, 11, 18, 12, 0, 0);

  it('issues a token that verifies until it expires', () => {
    const { token, expiresAt } = sessions.issue('cred-1', SECRET, now);
    expect(sessions.verify(token, SECRET, now)).toEqual({
      passkeyId: 'cred-1',
      exp: now / 1000 + SESSION_SECONDS,
    });
    expect(expiresAt).toBe(
      new Date(now + SESSION_SECONDS * 1000).toISOString(),
    );
    expect(
      sessions.verify(token, SECRET, now + SESSION_SECONDS * 1000),
    ).toBeNull();
  });

  it('rejects a token signed with another secret', () => {
    const { token } = sessions.issue('cred-1', SECRET, now);
    expect(sessions.verify(token, 'b'.repeat(32), now)).toBeNull();
  });

  it('rejects a tampered payload', () => {
    const { token } = sessions.issue('cred-1', SECRET, now);
    const [, signature] = token.split('.');
    const forged = Buffer.from(
      JSON.stringify({ passkeyId: 'cred-1', exp: 9999999999 }),
    ).toString('base64url');
    expect(sessions.verify(`${forged}.${signature}`, SECRET, now)).toBeNull();
  });

  it('rejects malformed tokens', () => {
    for (const token of ['', 'abc', 'a.b.c', '.', 'e30.']) {
      expect(sessions.verify(token, SECRET, now)).toBeNull();
    }
  });
});

describe('readAuthConfig', () => {
  const base = {
    ADMIN_SESSION_SECRET: SECRET,
    WEBAUTHN_RP_ID: 'localhost',
    WEBAUTHN_ORIGINS: 'http://localhost:5173/, https://example.com',
  };

  it('reads the settings and trims origins', () => {
    expect(readAuthConfig(base)).toEqual({
      sessionSecret: SECRET,
      setupToken: null,
      rpId: 'localhost',
      rpName: 'Portfolio admin',
      origins: ['http://localhost:5173', 'https://example.com'],
    });
  });

  it('is off without a long enough secret, an RP ID or an origin', () => {
    expect(
      readAuthConfig({ ...base, ADMIN_SESSION_SECRET: 'short' }),
    ).toBeNull();
    expect(readAuthConfig({ ...base, WEBAUTHN_RP_ID: '' })).toBeNull();
    expect(readAuthConfig({ ...base, WEBAUTHN_ORIGINS: ' , ' })).toBeNull();
  });

  it('ignores a setup token shorter than 24 characters', () => {
    expect(
      readAuthConfig({ ...base, ADMIN_SETUP_TOKEN: 'too-short' }).setupToken,
    ).toBeNull();
    expect(
      readAuthConfig({ ...base, ADMIN_SETUP_TOKEN: 't'.repeat(24) }).setupToken,
    ).toBe('t'.repeat(24));
  });
});
