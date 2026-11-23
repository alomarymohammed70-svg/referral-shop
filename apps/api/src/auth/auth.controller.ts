import { Body, Controller, Get, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AuditService } from '../audit/audit.service.js';
import { AuthRateLimitService } from './auth-rate-limit.service.js';
import { AuthService } from './auth.service.js';
import { LoginDto, RegisterDto, RequestOtpDto } from './auth.dto.js';
import { OtpService } from './otp.service.js';
import { SessionGuard, type AuthenticatedRequest } from './session.guard.js';
import { SessionService } from './session.service.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly otp: OtpService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly rateLimit: AuthRateLimitService,
  ) {}

  @Post('otp/request')
  @ApiOperation({ summary: 'Request a registration OTP' })
  async requestOtp(@Body() dto: RequestOtpDto, @Req() request: FastifyRequest) {
    const ip = request.ip ?? 'unknown';
    await this.rateLimit.allowOtpRequest(`otp:ip:${ip}`);
    return this.otp.request(dto.phoneNumber, 'registration', request.id);
  }

  @Post('register')
  @ApiOperation({ summary: 'Register with phone, password, OTP and optional referral code' })
  async register(
    @Body() dto: RegisterDto,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const result = await this.auth.register(dto, this.context(request));
    reply.setCookie(
      this.sessions.getCookieName(),
      result.sessionToken,
      this.sessions.getCookieOptions(),
    );
    return { user: result.user };
  }

  @Post('login')
  @ApiOperation({ summary: 'Login with phone and password' })
  async login(
    @Body() dto: LoginDto,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const result = await this.auth.login(dto, this.context(request));
    reply.setCookie(
      this.sessions.getCookieName(),
      result.sessionToken,
      this.sessions.getCookieOptions(),
    );
    return { user: result.user };
  }

  @Post('logout')
  @ApiCookieAuth()
  @UseGuards(SessionGuard)
  @ApiOperation({ summary: 'Revoke the current session' })
  async logout(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const token = request.cookies?.[this.sessions.getCookieName()];
    await this.auth.logout(token, this.context(request), request.user?.id);
    reply.clearCookie(this.sessions.getCookieName(), this.sessions.getClearCookieOptions());
    return { success: true };
  }

  @Get('me')
  @ApiCookieAuth()
  @UseGuards(SessionGuard)
  @ApiOperation({ summary: 'Read the current authenticated user' })
  me(@Req() request: AuthenticatedRequest) {
    return { user: request.user };
  }

  private context(request: FastifyRequest) {
    return {
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
      requestId: request.id,
    };
  }
}
