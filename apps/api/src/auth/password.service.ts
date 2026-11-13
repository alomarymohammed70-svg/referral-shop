import { Injectable } from '@nestjs/common';
import { randomBytes, scrypt as nodeScrypt, timingSafeEqual } from 'node:crypto';

const KEY_LENGTH = 64;
const N = 16_384;
const R = 8;
const P = 1;

function derive(
  password: string,
  salt: Buffer,
  length: number,
  cost: { N: number; r: number; p: number },
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    nodeScrypt(password, salt, length, cost, (error, result) => {
      if (error) reject(error);
      else resolve(result);
    });
  });
}

@Injectable()
export class PasswordService {
  async hash(password: string): Promise<string> {
    const salt = randomBytes(16);
    const derived = await derive(password, salt, KEY_LENGTH, { N, r: R, p: P });
    return ['scrypt', N, R, P, salt.toString('hex'), derived.toString('hex')].join('$');
  }

  async verify(password: string, encoded: string | undefined): Promise<boolean> {
    if (!encoded) {
      await this.hash(password);
      return false;
    }
    const [algorithm, nValue, rValue, pValue, saltHex, hashHex] = encoded.split('$');
    if (algorithm !== 'scrypt' || !nValue || !rValue || !pValue || !saltHex || !hashHex)
      return false;
    try {
      const derived = await derive(password, Buffer.from(saltHex, 'hex'), hashHex.length / 2, {
        N: Number(nValue),
        r: Number(rValue),
        p: Number(pValue),
      });
      const expected = Buffer.from(hashHex, 'hex');
      return derived.length === expected.length && timingSafeEqual(derived, expected);
    } catch {
      return false;
    }
  }
}
