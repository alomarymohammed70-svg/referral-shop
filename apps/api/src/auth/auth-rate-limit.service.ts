import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

interface AttemptState {
  count: number;
  windowStartedAt: number;
}

@Injectable()
export class AuthRateLimitService {
  private readonly attempts = new Map<string, AttemptState>();
  private readonly maxAttempts = 10;
  private readonly windowMs = 15 * 60 * 1000;

  assertLoginAllowed(key: string): void {
    const state = this.attempts.get(key);
    if (
      state &&
      Date.now() - state.windowStartedAt < this.windowMs &&
      state.count >= this.maxAttempts
    ) {
      throw new HttpException('Please try again later', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  recordFailure(key: string): void {
    const current = this.attempts.get(key);
    if (!current || Date.now() - current.windowStartedAt >= this.windowMs) {
      this.attempts.set(key, { count: 1, windowStartedAt: Date.now() });
      return;
    }
    current.count += 1;
  }

  reset(key: string): void {
    this.attempts.delete(key);
  }
}
