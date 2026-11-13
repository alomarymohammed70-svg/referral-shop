import { describe, expect, it } from 'vitest';
import { HealthController } from '../src/health/health.controller.js';

describe('HealthController', () => {
  it('returns a foundation health response', () => {
    expect(new HealthController().getHealth()).toEqual({
      status: 'ok',
      service: 'api',
      stage: 'foundation',
    });
  });
});
