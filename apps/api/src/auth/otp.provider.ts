import { Inject, Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface OtpDeliveryProvider {
  send(phoneNumberE164: string, code: string): Promise<void>;
}

export const SMS_HTTP_TRANSPORT = 'SMS_HTTP_TRANSPORT';

export type SmsHttpTransport = (
  url: string,
  init: RequestInit,
) => Promise<Pick<Response, 'ok' | 'status'>>;

@Injectable()
export class DevelopmentOtpProvider implements OtpDeliveryProvider {
  constructor(@Optional() private readonly config?: ConfigService) {}

  async send(phoneNumberE164: string, code: string): Promise<void> {
    if (this.config?.get<string>('NODE_ENV') === 'production') {
      throw new ServiceUnavailableException('Development OTP provider is forbidden in production');
    }
    console.info('otp.development_delivery', { phoneNumberE164, code });
  }
}

@Injectable()
export class SmsOtpProvider implements OtpDeliveryProvider {
  private readonly transport: SmsHttpTransport;

  constructor(
    private readonly config: ConfigService,
    @Optional() @Inject(SMS_HTTP_TRANSPORT) transport?: SmsHttpTransport,
  ) {
    this.transport = transport ?? ((url, init) => fetch(url, init));
  }

  async send(phoneNumberE164: string, code: string): Promise<void> {
    const nodeEnv = this.config.get<string>('NODE_ENV');
    const webhookUrl = this.config.get<string>('SMS_WEBHOOK_URL')?.trim();
    const apiKey = this.config.get<string>('SMS_API_KEY')?.trim();
    const senderId = this.config.get<string>('SMS_SENDER_ID')?.trim();
    const timeoutMs = this.config.get<number>('SMS_TIMEOUT_MS', 5000);

    if (!webhookUrl || !apiKey) {
      throw new ServiceUnavailableException('SMS provider is not configured');
    }

    if (nodeEnv === 'production' && !webhookUrl.startsWith('https://')) {
      throw new ServiceUnavailableException('SMS provider must use HTTPS in production');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await this.transport(webhookUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          to: phoneNumberE164,
          code,
          ...(senderId ? { senderId } : {}),
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        console.warn('otp.sms_delivery_failed', { status: response.status });
        throw new ServiceUnavailableException('Unable to deliver verification code');
      }
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        throw error;
      }
      const reason =
        error instanceof Error && error.name === 'AbortError' ? 'timeout' : 'network_error';
      console.warn('otp.sms_delivery_error', { reason });
      throw new ServiceUnavailableException('Unable to deliver verification code');
    } finally {
      clearTimeout(timer);
    }
  }
}
