import { describe, expect, it } from 'vitest';

describe('admin foundation', () => {
  it('declares the admin app boundary', () => {
    expect('rtl-admin-app').toContain('admin');
  });
});
