export const COMMISSION_RATES = Object.freeze({
  1: 2_000,
  2: 1_000,
  3: 500,
} as const);

export type CommissionLevel = 1 | 2 | 3;

export function commissionRate(level: CommissionLevel): string {
  return (COMMISSION_RATES[level] / 10_000).toFixed(4);
}

export function calculateCommissionCents(baseCents: bigint, level: CommissionLevel): bigint {
  if (baseCents < 0n) throw new Error('Commission base cannot be negative');
  return (baseCents * BigInt(COMMISSION_RATES[level])) / 10_000n;
}

export function decimalToCents(value: string): bigint {
  const normalized = value.trim();
  const match = /^\d+(?:\.\d{1,2})?$/.exec(normalized);
  if (!match) throw new Error('Invalid database monetary value');
  const [whole, fraction = ''] = normalized.split('.');
  return BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, '0') || '0');
}

export function centsToDecimal(cents: bigint): string {
  if (cents < 0n) throw new Error('Money cannot be negative');
  return `${cents / 100n}.${(cents % 100n).toString().padStart(2, '0')}`;
}
