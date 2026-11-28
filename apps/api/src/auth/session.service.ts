import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'node:crypto';
import { AuthRepository } from './auth.repository.js';
import type { AuthenticatedUser, RequestContext, SessionUser } from './auth.types.js';

@Injectable()
export class SessionService {
  private readonly ttlSeconds: number;
  private readonly cookieName: string;

  constructor(
    private readonly config: ConfigService,
    private readonly repository: AuthRepository,
  ) {
    this.ttlSeconds = config.get<number>('SESSION_TTL_SECONDS', 2_592_000);
    this.cookieName = config.get<string>('SESSION_COOKIE_NAME', 'webdev_app_session');
  }

  getCookieName(): string {
    return this.cookieName;
  }

  getCookieOptions(): {
    httpOnly: true;
    secure: boolean;
    sameSite: 'lax' | 'strict' | 'none';
    path: '/';
    maxAge: number;
  } {
    const isProduction = this.config.get<string>('NODE_ENV') === 'production';
    return {
      httpOnly: true,
      secure: isProduction || this.config.get<string>('SESSION_COOKIE_SECURE', 'false') === 'true',
      sameSite: this.config.get<'lax' | 'strict' | 'none'>('SESSION_COOKIE_SAME_SITE', 'lax'),
      path: '/',
      maxAge: this.ttlSeconds,
    };
  }

  getClearCookieOptions(): {
    httpOnly: true;
    secure: boolean;
    sameSite: 'lax' | 'strict' | 'none';
    path: '/';
  } {
    const isProduction = this.config.get<string>('NODE_ENV') === 'production';
    return {
      httpOnly: true,
      secure: isProduction || this.config.get<string>('SESSION_COOKIE_SECURE', 'false') === 'true',
      sameSite: this.config.get<'lax' | 'strict' | 'none'>('SESSION_COOKIE_SAME_SITE', 'lax'),
      path: '/',
    };
  }

  async create(user: AuthenticatedUser, context: RequestContext): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.repository.createSession({
      userId: user.id,
      tokenHash: this.hash(token),
      expiresAt: new Date(Date.now() + this.ttlSeconds * 1000),
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
    });
    return token;
  }

  async resolve(token: string | undefined): Promise<SessionUser | undefined> {
    if (!token) return undefined;
    const result = await this.repository.findSessionUser(this.hash(token));
    return result ? { ...result.user, sessionId: result.sessionId } : undefined;
  }

  async revoke(token: string | undefined): Promise<void> {
    if (token) await this.repository.revokeSession(this.hash(token));
  }

  hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
