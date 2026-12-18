import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';

/** App-wide settings, shared by main.ts and the e2e tests. */
export const configureApp = (app: NestExpressApplication): void => {
  // Behind Railway's proxy, trust that many hops so request.ip is the
  // client's address (the sign-in rate limit keys on it).
  const proxyHops = Number(process.env.TRUST_PROXY_HOPS);
  if (Number.isInteger(proxyHops) && proxyHops > 0) {
    app.set('trust proxy', proxyHops);
  }
  app.enableCors({
    origin: '*',
  });
  // whitelist drops body fields no DTO declares, so services that pass a DTO
  // straight to Prisma can't be handed extra columns such as `id`.
  app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
};
