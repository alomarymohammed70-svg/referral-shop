import { describe, expect, it } from 'vitest';
import { environmentNameSchema, isProduction } from './index.js';

describe('config helpers', () => {
  it('recognizes production explicitly', () => {
    expect(environmentNameSchema.parse('production')).toBe('production');
    expect(isProduction('production')).toBe(true);
    expect(isProduction('development')).toBe(false);
  });
});
