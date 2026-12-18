import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { readAuthConfig } from './auth.config';
import { AdminGuard, TAdminRequest, bearerToken } from './admin.guard';
import { AuthService } from './auth.service';
import {
  LoginVerifyDto,
  RegisterOptionsDto,
  RegisterVerifyDto,
} from './dto/auth.dto';
import { SessionService, TSession } from './session.service';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
  ) {}

  /** The session behind the request's token, if any. Never throws. */
  private optionalSession(request: TAdminRequest): TSession | null {
    const config = readAuthConfig();
    const token = bearerToken(request);
    return config && token
      ? this.sessions.verify(token, config.sessionSecret)
      : null;
  }

  @Get('status')
  status() {
    return this.auth.status();
  }

  @Post('register/options')
  @HttpCode(200)
  registerOptions(
    @Req() request: TAdminRequest,
    @Body() body: RegisterOptionsDto,
  ) {
    return this.auth.registrationOptions(
      this.optionalSession(request),
      body.setupToken,
    );
  }

  @Post('register/verify')
  @HttpCode(200)
  registerVerify(
    @Req() request: TAdminRequest,
    @Body() body: RegisterVerifyDto,
  ) {
    return this.auth.verifyRegistration(this.optionalSession(request), body);
  }

  @Post('login/options')
  @HttpCode(200)
  loginOptions() {
    return this.auth.loginOptions();
  }

  @Post('login/verify')
  @HttpCode(200)
  loginVerify(@Body() body: LoginVerifyDto) {
    return this.auth.verifyLogin(body);
  }

  /** 200 while the token is valid; the admin checks this on load. */
  @Get('session')
  @UseGuards(AdminGuard)
  session(@Req() request: TAdminRequest) {
    return {
      expiresAt: new Date(request.adminSession.exp * 1000).toISOString(),
    };
  }

  @Get('passkeys')
  @UseGuards(AdminGuard)
  passkeys(@Req() request: TAdminRequest) {
    return this.auth.listPasskeys(request.adminSession);
  }

  @Delete('passkeys/:id')
  @UseGuards(AdminGuard)
  removePasskey(@Param('id') id: string) {
    return this.auth.removePasskey(id);
  }
}
