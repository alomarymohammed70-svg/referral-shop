import { BadRequestException, Injectable } from '@nestjs/common';
import { parsePhoneNumberFromString } from 'libphonenumber-js';

@Injectable()
export class PhoneService {
  normalize(value: string): string {
    const parsed = parsePhoneNumberFromString(value);
    if (!parsed || !parsed.isValid() || !parsed.number.startsWith('+')) {
      throw new BadRequestException('Invalid phone number');
    }
    return parsed.number;
  }
}
