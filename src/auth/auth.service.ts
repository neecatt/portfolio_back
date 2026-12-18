import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  AuthenticationResponseJSON,
  AuthenticatorTransportFuture,
  RegistrationResponseJSON,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { createHash, timingSafeEqual } from 'crypto';
import { PrismaService } from 'src/prisma/prisma.service';
import { TAuthConfig, readAuthConfig, requireAuthConfig } from './auth.config';
import { SessionService, TSession } from './session.service';

type TChallengeKind = 'register' | 'login';

/** How long a WebAuthn ceremony may take. */
const CHALLENGE_MS = 5 * 60 * 1000;
/**
 * Open challenges kept at once. Past this the oldest are dropped instead of
 * refusing new ones, so a flood can't lock the admin out; the per-IP limit
 * on /auth (AuthRateLimitGuard) keeps one caller from cycling them.
 */
const MAX_OPEN_CHALLENGES = 200;

const TRANSPORTS: AuthenticatorTransportFuture[] = [
  'ble',
  'cable',
  'hybrid',
  'internal',
  'nfc',
  'smart-card',
  'usb',
];

const toTransports = (values: string[]): AuthenticatorTransportFuture[] =>
  TRANSPORTS.filter((transport) => values.includes(transport));

/** Compares two secrets in constant time, whatever their lengths. */
const sameSecret = (given: string, expected: string): boolean =>
  timingSafeEqual(
    createHash('sha256').update(given).digest(),
    createHash('sha256').update(expected).digest(),
  );

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
  ) {}

  /** What the sign-in page needs to know. Says nothing secret. */
  async status() {
    const config = readAuthConfig();
    if (!config) {
      return { configured: false, hasPasskey: false, setupOpen: false };
    }
    const count = await this.prisma.adminPasskey.count();
    return {
      configured: true,
      hasPasskey: count > 0,
      setupOpen: config.setupToken !== null,
    };
  }

  /**
   * The session behind a bearer token, or null. Like AdminGuard, it also
   * needs the passkey to still exist, so a removed passkey's session can't
   * register a new one.
   */
  async sessionFromToken(token: string | null): Promise<TSession | null> {
    const config = readAuthConfig();
    const session =
      config && token
        ? this.sessions.verify(token, config.sessionSecret)
        : null;
    if (!session) return null;
    const passkey = await this.prisma.adminPasskey.findUnique({
      where: { id: session.passkeyId },
      select: { id: true },
    });
    return passkey ? session : null;
  }

  /** Registration is allowed with a live session, or with the setup token. */
  private assertMayRegister(
    config: TAuthConfig,
    session: TSession | null,
    setupToken: string | undefined,
  ) {
    if (session) return;
    if (!config.setupToken) {
      throw new ForbiddenException(
        'Adding a passkey needs a signed-in session, or ADMIN_SETUP_TOKEN on the server.',
      );
    }
    if (!setupToken || !sameSecret(setupToken, config.setupToken)) {
      throw new UnauthorizedException('That setup token is wrong.');
    }
  }

  private async createChallenge(challenge: string, kind: TChallengeKind) {
    const now = new Date();
    await this.prisma.adminChallenge.deleteMany({
      where: { expiresAt: { lt: now } },
    });
    const open = await this.prisma.adminChallenge.count();
    if (open >= MAX_OPEN_CHALLENGES) {
      const oldest = await this.prisma.adminChallenge.findMany({
        orderBy: { createdAt: 'asc' },
        take: open - MAX_OPEN_CHALLENGES + 1,
        select: { id: true },
      });
      await this.prisma.adminChallenge.deleteMany({
        where: { id: { in: oldest.map((row) => row.id) } },
      });
    }
    const row = await this.prisma.adminChallenge.create({
      data: {
        challenge,
        kind,
        expiresAt: new Date(now.getTime() + CHALLENGE_MS),
      },
    });
    return row.id;
  }

  /** Returns the challenge and deletes it, so each one works once. */
  private async consumeChallenge(
    id: string,
    kind: TChallengeKind,
  ): Promise<string> {
    const row = await this.prisma.adminChallenge.findUnique({ where: { id } });
    if (row) {
      await this.prisma.adminChallenge
        .delete({ where: { id } })
        .catch(() => undefined);
    }
    if (!row || row.kind !== kind || row.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException(
        'This sign-in request expired. Start again.',
      );
    }
    return row.challenge;
  }

  async registrationOptions(session: TSession | null, setupToken?: string) {
    const config = requireAuthConfig();
    this.assertMayRegister(config, session, setupToken);
    const existing = await this.prisma.adminPasskey.findMany({
      select: { id: true, transports: true },
    });
    const options = await generateRegistrationOptions({
      rpName: config.rpName,
      rpID: config.rpId,
      userName: 'admin',
      userDisplayName: 'Portfolio admin',
      attestationType: 'none',
      excludeCredentials: existing.map((passkey) => ({
        id: passkey.id,
        transports: toTransports(passkey.transports),
      })),
      authenticatorSelection: {
        residentKey: 'required',
        userVerification: 'required',
      },
    });
    const challengeId = await this.createChallenge(
      options.challenge,
      'register',
    );
    return { challengeId, options };
  }

  async verifyRegistration(
    session: TSession | null,
    input: {
      challengeId: string;
      response: RegistrationResponseJSON;
      name?: string;
      setupToken?: string;
    },
  ) {
    const config = requireAuthConfig();
    this.assertMayRegister(config, session, input.setupToken);
    const expectedChallenge = await this.consumeChallenge(
      input.challengeId,
      'register',
    );

    let verification: Awaited<ReturnType<typeof verifyRegistrationResponse>>;
    try {
      verification = await verifyRegistrationResponse({
        response: input.response,
        expectedChallenge,
        expectedOrigin: config.origins,
        expectedRPID: config.rpId,
        requireUserVerification: true,
      });
    } catch (error) {
      this.logger.warn(
        `Passkey registration rejected: ${(error as Error).message}`,
      );
      throw new BadRequestException("That passkey couldn't be verified.");
    }
    if (!verification.verified || !verification.registrationInfo) {
      throw new BadRequestException("That passkey couldn't be verified.");
    }

    const { credential, credentialDeviceType, credentialBackedUp } =
      verification.registrationInfo;
    const passkey = await this.prisma.adminPasskey.create({
      data: {
        id: credential.id,
        publicKey: Buffer.from(credential.publicKey),
        counter: credential.counter,
        transports: credential.transports ?? [],
        deviceType: credentialDeviceType,
        backedUp: credentialBackedUp,
        name: input.name?.trim() || 'Passkey',
      },
    });
    this.logger.log('A passkey was registered for the admin.');
    return {
      passkey: this.describe(passkey),
      session: this.sessions.issue(passkey.id, config.sessionSecret),
    };
  }

  async loginOptions() {
    const config = requireAuthConfig();
    if ((await this.prisma.adminPasskey.count()) === 0) {
      throw new NotFoundException('No passkey is registered yet.');
    }
    // No allowCredentials: the browser offers the site's discoverable passkeys.
    const options = await generateAuthenticationOptions({
      rpID: config.rpId,
      userVerification: 'required',
    });
    const challengeId = await this.createChallenge(options.challenge, 'login');
    return { challengeId, options };
  }

  async verifyLogin(input: {
    challengeId: string;
    response: AuthenticationResponseJSON;
  }) {
    const config = requireAuthConfig();
    const expectedChallenge = await this.consumeChallenge(
      input.challengeId,
      'login',
    );
    const passkey =
      typeof input.response?.id === 'string'
        ? await this.prisma.adminPasskey.findUnique({
            where: { id: input.response.id },
          })
        : null;
    if (!passkey) {
      throw new UnauthorizedException("That passkey isn't registered here.");
    }

    let verification: Awaited<ReturnType<typeof verifyAuthenticationResponse>>;
    try {
      verification = await verifyAuthenticationResponse({
        response: input.response,
        expectedChallenge,
        expectedOrigin: config.origins,
        expectedRPID: config.rpId,
        credential: {
          id: passkey.id,
          publicKey: new Uint8Array(passkey.publicKey),
          counter: passkey.counter,
          transports: toTransports(passkey.transports),
        },
        requireUserVerification: true,
      });
    } catch (error) {
      this.logger.warn(`Passkey sign-in rejected: ${(error as Error).message}`);
      throw new UnauthorizedException("That passkey couldn't be verified.");
    }
    if (!verification.verified) {
      throw new UnauthorizedException("That passkey couldn't be verified.");
    }

    await this.prisma.adminPasskey.update({
      where: { id: passkey.id },
      data: {
        counter: verification.authenticationInfo.newCounter,
        lastUsedAt: new Date(),
      },
    });
    return { session: this.sessions.issue(passkey.id, config.sessionSecret) };
  }

  async listPasskeys(session: TSession) {
    const passkeys = await this.prisma.adminPasskey.findMany({
      orderBy: { createdAt: 'asc' },
    });
    return passkeys.map((passkey) => ({
      ...this.describe(passkey),
      current: passkey.id === session.passkeyId,
    }));
  }

  async removePasskey(id: string) {
    const passkey = await this.prisma.adminPasskey.findUnique({
      where: { id },
    });
    if (!passkey) throw new NotFoundException('That passkey no longer exists.');
    if ((await this.prisma.adminPasskey.count()) <= 1) {
      throw new BadRequestException(
        "You can't remove the last passkey; you'd be locked out.",
      );
    }
    await this.prisma.adminPasskey.delete({ where: { id } });
    return { removed: true };
  }

  private describe(passkey: {
    id: string;
    name: string;
    deviceType: string;
    backedUp: boolean;
    createdAt: Date;
    lastUsedAt: Date | null;
  }) {
    return {
      id: passkey.id,
      name: passkey.name,
      synced: passkey.deviceType === 'multiDevice' && passkey.backedUp,
      createdAt: passkey.createdAt,
      lastUsedAt: passkey.lastUsedAt,
    };
  }
}
