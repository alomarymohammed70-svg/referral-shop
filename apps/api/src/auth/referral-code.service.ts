import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';

@Injectable()
export class ReferralCodeService {
  generate(): string {
    return `REF${randomBytes(6)
      .toString('base64url')
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 9)}`;
  }
}
