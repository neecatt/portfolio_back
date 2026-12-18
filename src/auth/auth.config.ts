import { ServiceUnavailableException } from '@nestjs/common';

/** Settings for admin passkey sign-in, read from the environment. */
export type TAuthConfig = {
  /** HMAC key for session tokens. */
  sessionSecret: string;
  /** Lets a new passkey be registered without a session; null turns that off. */
  setupToken: string | null;
  /** The site's domain, e.g. "localhost" or "example.com". */
  rpId: string;
  rpName: string;
  /** Origins allowed to use the passkeys, e.g. "https://example.com". */
  origins: string[];
};

const MIN_SECRET_LENGTH = 32;
const MIN_SETUP_TOKEN_LENGTH = 24;

/**
 * Reads the config, or null when sign-in isn't set up. Short secrets count as
 * missing, so a weak value never quietly protects the admin.
 */
export const readAuthConfig = (
  env: NodeJS.ProcessEnv = process.env,
): TAuthConfig | null => {
  const sessionSecret = env.ADMIN_SESSION_SECRET?.trim() ?? '';
  const rpId = env.WEBAUTHN_RP_ID?.trim() ?? '';
  const origins = (env.WEBAUTHN_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin !== '');
  if (
    sessionSecret.length < MIN_SECRET_LENGTH ||
    !rpId ||
    origins.length === 0
  ) {
    return null;
  }
  const setupToken = env.ADMIN_SETUP_TOKEN?.trim() ?? '';
  return {
    sessionSecret,
    setupToken: setupToken.length >= MIN_SETUP_TOKEN_LENGTH ? setupToken : null,
    rpId,
    rpName: env.WEBAUTHN_RP_NAME?.trim() || 'Portfolio admin',
    origins,
  };
};

/** The config, or a 503 that says what is missing. Fails closed. */
export const requireAuthConfig = (): TAuthConfig => {
  const config = readAuthConfig();
  if (!config) {
    throw new ServiceUnavailableException(
      'Admin sign-in is not configured: set ADMIN_SESSION_SECRET (32+ characters), WEBAUTHN_RP_ID and WEBAUTHN_ORIGINS.',
    );
  }
  return config;
};
