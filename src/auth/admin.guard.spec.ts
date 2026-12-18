import {
  ExecutionContext,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { AdminGuard, TAdminRequest } from './admin.guard';
import { SessionService } from './session.service';

const SECRET = 's'.repeat(32);

const contextFor = (request: Partial<TAdminRequest>) =>
  ({
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext);

describe('AdminGuard', () => {
  const sessions = new SessionService();
  const env = process.env;
  let findUnique: jest.Mock;
  let guard: AdminGuard;

  beforeEach(() => {
    process.env = {
      ...env,
      ADMIN_SESSION_SECRET: SECRET,
      WEBAUTHN_RP_ID: 'localhost',
      WEBAUTHN_ORIGINS: 'http://localhost:5173',
    };
    findUnique = jest.fn().mockResolvedValue({ id: 'cred-1' });
    guard = new AdminGuard(sessions, {
      adminPasskey: { findUnique },
    } as unknown as PrismaService);
  });

  afterAll(() => {
    process.env = env;
  });

  it('lets a valid session through and attaches it', async () => {
    const { token } = sessions.issue('cred-1', SECRET);
    const request: Partial<TAdminRequest> = {
      headers: { authorization: `Bearer ${token}` },
    };
    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(request.adminSession?.passkeyId).toBe('cred-1');
  });

  it('rejects a request without a token', async () => {
    await expect(
      guard.canActivate(contextFor({ headers: {} })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a forged token', async () => {
    const { token } = sessions.issue('cred-1', 'x'.repeat(32));
    await expect(
      guard.canActivate(
        contextFor({ headers: { authorization: `Bearer ${token}` } }),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a session whose passkey was removed', async () => {
    findUnique.mockResolvedValue(null);
    const { token } = sessions.issue('cred-1', SECRET);
    await expect(
      guard.canActivate(
        contextFor({ headers: { authorization: `Bearer ${token}` } }),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('fails closed when sign-in is not configured', async () => {
    delete process.env.ADMIN_SESSION_SECRET;
    await expect(
      guard.canActivate(contextFor({ headers: {} })),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
