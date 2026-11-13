import { describe, expect, it } from 'vitest';
import type { HealthResponse } from './index.js';

describe('contracts', () => {
  it('keeps the health response shape explicit', () => {
    const response: HealthResponse = { status: 'ok', service: 'api', stage: 'foundation' };
    expect(response.status).toBe('ok');
  });
});
