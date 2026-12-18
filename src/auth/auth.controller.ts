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
import { AdminGuard, TAdminRequest, bearerToken } from './admin.guard';
import { AuthService } from './auth.service';
import { AuthRateLimitGuard } from './rate-limit.guard';
import {
  LoginVerifyDto,
  RegisterOptionsDto,
  RegisterVerifyDto,
} from './dto/auth.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Get('status')
  status() {
    return this.auth.status();
  }

  @Post('register/options')
  @HttpCode(200)
  @UseGuards(AuthRateLimitGuard)
  async registerOptions(
    @Req() request: TAdminRequest,
    @Body() body: RegisterOptionsDto,
  ) {
    return this.auth.registrationOptions(
      await this.auth.sessionFromToken(bearerToken(request)),
      body.setupToken,
    );
  }

  @Post('register/verify')
  @HttpCode(200)
  @UseGuards(AuthRateLimitGuard)
  async registerVerify(
    @Req() request: TAdminRequest,
    @Body() body: RegisterVerifyDto,
  ) {
    return this.auth.verifyRegistration(
      await this.auth.sessionFromToken(bearerToken(request)),
      body,
    );
  }

  @Post('login/options')
  @HttpCode(200)
  @UseGuards(AuthRateLimitGuard)
  loginOptions() {
    return this.auth.loginOptions();
  }

  @Post('login/verify')
  @HttpCode(200)
  @UseGuards(AuthRateLimitGuard)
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
