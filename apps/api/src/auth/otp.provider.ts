import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface OtpDeliveryProvider {
  send(phoneNumberE164: string, code: string): Promise<void>;
}

@Injectable()
export class DevelopmentOtpProvider implements OtpDeliveryProvider {
  async send(phoneNumberE164: string, code: string): Promise<void> {
    console.info('otp.development_delivery', { phoneNumberE164, code });
  }
}

@Injectable()
export class SmsOtpProvider implements OtpDeliveryProvider {
  constructor(private readonly config: ConfigService) {}

  async send(_phoneNumberE164: string, _code: string): Promise<void> {
    if (this.config.get<string>('NODE_ENV') === 'production') {
      throw new ServiceUnavailableException('SMS provider is not configured');
    }
    throw new ServiceUnavailableException(
      'SMS provider is only available in production integration',
    );
  }
}
