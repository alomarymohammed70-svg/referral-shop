import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CommissionService } from './commission.service.js';

const DEFAULT_RELEASE_INTERVAL_MS = 60_000;

@Injectable()
export class CommissionReleaseScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CommissionReleaseScheduler.name);
  private timer: NodeJS.Timeout | undefined;
  private inFlight: Promise<void> | undefined;
  private stopped = false;

  constructor(
    private readonly commissions: CommissionService,
    @Optional() private readonly config?: ConfigService,
  ) {}

  onModuleInit(): void {
    const nodeEnv = this.config?.get<string>('NODE_ENV') ?? process.env.NODE_ENV;
    if (nodeEnv === 'test') {
      return;
    }
    this.stopped = false;
    this.timer = setInterval(() => {
      void this.runOnce();
    }, DEFAULT_RELEASE_INTERVAL_MS);
    this.timer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
    if (this.inFlight) {
      await this.inFlight;
    }
  }

  async runOnce(): Promise<void> {
    if (this.stopped || this.inFlight) {
      return this.inFlight;
    }
    this.inFlight = (async () => {
      try {
        const released = await this.commissions.releaseEligibleCommissions();
        if (released.length > 0) {
          this.logger.log(`Released ${released.length} eligible commission(s)`);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(`Commission release sweep failed: ${message}`);
      } finally {
        this.inFlight = undefined;
      }
    })();
    return this.inFlight;
  }
}
