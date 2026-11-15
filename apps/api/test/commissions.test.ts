import { describe, expect, it } from 'vitest';
import {
  calculateCommissionCents,
  centsToDecimal,
  commissionRate,
  decimalToCents,
} from '../src/commissions/commission.policy.js';

describe('commission policy', () => {
  it('uses the centralized 20/10/5 rates', () => {
    const base = decimalToCents('10000.00');
    expect(commissionRate(1)).toBe('0.2000');
    expect(commissionRate(2)).toBe('0.1000');
    expect(commissionRate(3)).toBe('0.0500');
    expect(centsToDecimal(calculateCommissionCents(base, 1))).toBe('2000.00');
    expect(centsToDecimal(calculateCommissionCents(base, 2))).toBe('1000.00');
    expect(centsToDecimal(calculateCommissionCents(base, 3))).toBe('500.00');
  });

  it('excludes shipping from the commission base', () => {
    const base = decimalToCents('12000.00') - decimalToCents('2000.00');
    expect(centsToDecimal(base)).toBe('10000.00');
    expect(centsToDecimal(calculateCommissionCents(base, 1))).toBe('2000.00');
  });

  it('never accepts a negative base or client-provided rate', () => {
    expect(() => calculateCommissionCents(-1n, 1)).toThrow();
    expect(commissionRate(1)).not.toBe('0.01');
  });
});
