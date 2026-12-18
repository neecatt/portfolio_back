import {
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { PrismaService } from 'src/prisma/prisma.service';
import { AuthService } from './auth.service';
import { SessionService } from './session.service';

jest.mock('@simplewebauthn/server', () => ({
  generateRegistrationOptions: jest
    .fn()
    .mockResolvedValue({ challenge: 'reg-challenge' }),
  generateAuthenticationOptions: jest
    .fn()
    .mockResolvedValue({ challenge: 'login-challenge' }),
  verifyRegistrationResponse: jest.fn(),
  verifyAuthenticationResponse: jest.fn(),
}));

const SETUP = 'setup-token-'.padEnd(32, 'x');
const CHALLENGE_ID = '6f1c1d4e-8a5b-4c1e-9f0a-2b3c4d5e6f70';

const passkeyRow = {
  id: 'cred-1',
  publicKey: Buffer.from([1, 2, 3]),
  counter: 4,
  transports: ['internal', 'bogus'],
  deviceType: 'multiDevice',
  backedUp: true,
  name: 'MacBook',
  createdAt: new Date('2026-12-18T00:00:00Z'),
  lastUsedAt: null,
};

describe('AuthService', () => {
  const env = process.env;
  let prisma: {
    adminPasskey: Record<
      'count' | 'findMany' | 'findUnique' | 'create' | 'update' | 'delete',
      jest.Mock
    >;
    adminChallenge: Record<
      'deleteMany' | 'count' | 'create' | 'findUnique' | 'findMany' | 'delete',
      jest.Mock
    >;
  };
  let service: AuthService;

  const challengeRow = (kind: string, expiresInMs = 60_000) => ({
    id: CHALLENGE_ID,
    challenge: `${kind}-challenge`,
    kind,
    expiresAt: new Date(Date.now() + expiresInMs),
  });

  beforeEach(() => {
    process.env = {
      ...env,
      ADMIN_SESSION_SECRET: 's'.repeat(32),
      ADMIN_SETUP_TOKEN: SETUP,
      WEBAUTHN_RP_ID: 'localhost',
      WEBAUTHN_ORIGINS: 'http://localhost:5173',
    };
    prisma = {
      adminPasskey: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue(passkeyRow),
        update: jest.fn().mockResolvedValue(passkeyRow),
        delete: jest.fn().mockResolvedValue(passkeyRow),
      },
      adminChallenge: {
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue({ id: CHALLENGE_ID }),
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        delete: jest.fn().mockResolvedValue({}),
      },
    };
    service = new AuthService(
      prisma as unknown as PrismaService,
      new SessionService(),
    );
    jest.mocked(verifyRegistrationResponse).mockReset();
    jest.mocked(verifyAuthenticationResponse).mockReset();
  });

  afterAll(() => {
    process.env = env;
  });

  describe('status', () => {
    it('reports an unconfigured server', async () => {
      delete process.env.WEBAUTHN_RP_ID;
      await expect(service.status()).resolves.toEqual({
        configured: false,
        hasPasskey: false,
        setupOpen: false,
      });
    });

    it('reports passkeys and an open setup', async () => {
      prisma.adminPasskey.count.mockResolvedValue(1);
      await expect(service.status()).resolves.toEqual({
        configured: true,
        hasPasskey: true,
        setupOpen: true,
      });
    });
  });

  describe('registration', () => {
    it('needs the setup token without a session', async () => {
      await expect(service.registrationOptions(null)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      await expect(
        service.registrationOptions(null, 'wrong'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      await expect(service.registrationOptions(null, SETUP)).resolves.toEqual({
        challengeId: CHALLENGE_ID,
        options: { challenge: 'reg-challenge' },
      });
    });

    it('is closed without a session when no setup token is set', async () => {
      delete process.env.ADMIN_SETUP_TOKEN;
      await expect(
        service.registrationOptions(null, SETUP),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('lets a signed-in admin add a passkey without the token', async () => {
      await expect(
        service.registrationOptions({ passkeyId: 'cred-0', exp: 9999999999 }),
      ).resolves.toHaveProperty('challengeId', CHALLENGE_ID);
    });

    it('drops the oldest challenges instead of refusing when full', async () => {
      prisma.adminChallenge.count.mockResolvedValue(201);
      prisma.adminChallenge.findMany.mockResolvedValue([
        { id: 'old-1' },
        { id: 'old-2' },
      ]);
      await expect(
        service.registrationOptions(null, SETUP),
      ).resolves.toHaveProperty('challengeId', CHALLENGE_ID);
      expect(prisma.adminChallenge.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ orderBy: { createdAt: 'asc' }, take: 2 }),
      );
      expect(prisma.adminChallenge.deleteMany).toHaveBeenLastCalledWith({
        where: { id: { in: ['old-1', 'old-2'] } },
      });
    });

    it('stores a verified passkey and signs in', async () => {
      jest.mocked(verifyRegistrationResponse).mockResolvedValue({
        verified: true,
        registrationInfo: {
          credential: {
            id: 'cred-1',
            publicKey: new Uint8Array([1, 2, 3]),
            counter: 0,
            transports: ['internal'],
          },
          credentialDeviceType: 'multiDevice',
          credentialBackedUp: true,
        },
      } as unknown as Awaited<ReturnType<typeof verifyRegistrationResponse>>);
      prisma.adminChallenge.findUnique.mockResolvedValue(
        challengeRow('register'),
      );

      const result = await service.verifyRegistration(null, {
        challengeId: CHALLENGE_ID,
        response: {} as RegistrationResponseJSON,
        name: ' MacBook ',
        setupToken: SETUP,
      });

      expect(verifyRegistrationResponse).toHaveBeenCalledWith(
        expect.objectContaining({
          expectedChallenge: 'register-challenge',
          expectedOrigin: ['http://localhost:5173'],
          expectedRPID: 'localhost',
          requireUserVerification: true,
        }),
      );
      expect(prisma.adminChallenge.delete).toHaveBeenCalledWith({
        where: { id: CHALLENGE_ID },
      });
      expect(prisma.adminPasskey.create.mock.calls[0][0].data).toMatchObject({
        id: 'cred-1',
        name: 'MacBook',
        transports: ['internal'],
      });
      expect(result.passkey).toMatchObject({ id: 'cred-1', synced: true });
      expect(typeof result.session.token).toBe('string');
    });

    it('rejects an expired or wrong-kind challenge', async () => {
      prisma.adminChallenge.findUnique.mockResolvedValue(
        challengeRow('register', -1),
      );
      await expect(
        service.verifyRegistration(null, {
          challengeId: CHALLENGE_ID,
          response: {} as RegistrationResponseJSON,
          setupToken: SETUP,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      prisma.adminChallenge.findUnique.mockResolvedValue(challengeRow('login'));
      await expect(
        service.verifyRegistration(null, {
          challengeId: CHALLENGE_ID,
          response: {} as RegistrationResponseJSON,
          setupToken: SETUP,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a response the library cannot verify', async () => {
      prisma.adminChallenge.findUnique.mockResolvedValue(
        challengeRow('register'),
      );
      jest
        .mocked(verifyRegistrationResponse)
        .mockRejectedValue(new Error('bad origin'));
      await expect(
        service.verifyRegistration(null, {
          challengeId: CHALLENGE_ID,
          response: {} as RegistrationResponseJSON,
          setupToken: SETUP,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.adminPasskey.create).not.toHaveBeenCalled();
    });
  });

  describe('login', () => {
    it('has nothing to offer before a passkey exists', async () => {
      await expect(service.loginOptions()).rejects.toThrow(/No passkey/);
    });

    it('signs in with a known passkey and stores the new counter', async () => {
      prisma.adminChallenge.findUnique.mockResolvedValue(challengeRow('login'));
      prisma.adminPasskey.findUnique.mockResolvedValue(passkeyRow);
      jest.mocked(verifyAuthenticationResponse).mockResolvedValue({
        verified: true,
        authenticationInfo: { newCounter: 5 },
      } as unknown as Awaited<ReturnType<typeof verifyAuthenticationResponse>>);

      const result = await service.verifyLogin({
        challengeId: CHALLENGE_ID,
        response: { id: 'cred-1' } as AuthenticationResponseJSON,
      });

      expect(verifyAuthenticationResponse).toHaveBeenCalledWith(
        expect.objectContaining({
          expectedChallenge: 'login-challenge',
          credential: expect.objectContaining({
            id: 'cred-1',
            counter: 4,
            transports: ['internal'],
          }),
        }),
      );
      expect(prisma.adminPasskey.update.mock.calls[0][0].data.counter).toBe(5);
      expect(typeof result.session.token).toBe('string');
    });

    it('rejects an unknown passkey', async () => {
      prisma.adminChallenge.findUnique.mockResolvedValue(challengeRow('login'));
      await expect(
        service.verifyLogin({
          challengeId: CHALLENGE_ID,
          response: { id: 'nope' } as AuthenticationResponseJSON,
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('rejects a failed assertion', async () => {
      prisma.adminChallenge.findUnique.mockResolvedValue(challengeRow('login'));
      prisma.adminPasskey.findUnique.mockResolvedValue(passkeyRow);
      jest.mocked(verifyAuthenticationResponse).mockResolvedValue({
        verified: false,
      } as unknown as Awaited<ReturnType<typeof verifyAuthenticationResponse>>);
      await expect(
        service.verifyLogin({
          challengeId: CHALLENGE_ID,
          response: { id: 'cred-1' } as AuthenticationResponseJSON,
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(prisma.adminPasskey.update).not.toHaveBeenCalled();
    });
  });

  describe('sessionFromToken', () => {
    const sessions = new SessionService();

    it('returns the session while its passkey exists', async () => {
      prisma.adminPasskey.findUnique.mockResolvedValue({ id: 'cred-1' });
      const { token } = sessions.issue('cred-1', 's'.repeat(32));
      await expect(service.sessionFromToken(token)).resolves.toMatchObject({
        passkeyId: 'cred-1',
      });
    });

    it("ignores a removed passkey's session, so it can't add passkeys", async () => {
      prisma.adminPasskey.findUnique.mockResolvedValue(null);
      const { token } = sessions.issue('cred-1', 's'.repeat(32));
      await expect(service.sessionFromToken(token)).resolves.toBeNull();
    });

    it('ignores missing and forged tokens', async () => {
      await expect(service.sessionFromToken(null)).resolves.toBeNull();
      const { token } = sessions.issue('cred-1', 'x'.repeat(32));
      await expect(service.sessionFromToken(token)).resolves.toBeNull();
      expect(prisma.adminPasskey.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('removePasskey', () => {
    it('refuses to remove the last passkey', async () => {
      prisma.adminPasskey.findUnique.mockResolvedValue(passkeyRow);
      prisma.adminPasskey.count.mockResolvedValue(1);
      await expect(service.removePasskey('cred-1')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(prisma.adminPasskey.delete).not.toHaveBeenCalled();
    });

    it('removes one of several', async () => {
      prisma.adminPasskey.findUnique.mockResolvedValue(passkeyRow);
      prisma.adminPasskey.count.mockResolvedValue(2);
      await expect(service.removePasskey('cred-1')).resolves.toEqual({
        removed: true,
      });
    });
  });
});
