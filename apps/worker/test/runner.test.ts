import { describe, expect, it } from 'vitest';
import { createJobRunner } from '../src/runner.js';

describe('job runner foundation', () => {
  it('starts and stops without registering business jobs', async () => {
    const runner = createJobRunner();
    runner.start();
    await expect(runner.stop()).resolves.toBeUndefined();
  });
});
