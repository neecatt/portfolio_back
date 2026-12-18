import { Global, Module } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { AdminGuard } from './admin.guard';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthRateLimitGuard } from './rate-limit.guard';
import { SessionService } from './session.service';

/** Passkey sign-in for the admin. Global, so any controller can use AdminGuard. */
@Global()
@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    SessionService,
    AdminGuard,
    AuthRateLimitGuard,
    PrismaService,
  ],
  // PrismaService too: AdminGuard needs it in every module that uses the guard.
  exports: [SessionService, AdminGuard, PrismaService],
})
export class AuthModule {}
