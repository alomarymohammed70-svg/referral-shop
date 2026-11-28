import { describe, expect, it } from 'vitest';
import { resolveAdminApiBase } from './auth';

describe('P0-6C — Admin API URL Hardening', () => {
  it('allows localhost fallback in development and test', () => {
    expect(resolveAdminApiBase(undefined, 'development')).toBe('http://localhost:4000/api');
    expect(resolveAdminApiBase('', 'test')).toBe('http://localhost:4000/api');
    expect(resolveAdminApiBase('http://localhost:4000/api/', 'development')).toBe(
      'http://localhost:4000/api',
    );
  });

  it('rejects missing or empty NEXT_PUBLIC_API_URL in production', () => {
    expect(() => resolveAdminApiBase(undefined, 'production')).toThrow(
      'NEXT_PUBLIC_API_URL must be explicitly configured in production',
    );
    expect(() => resolveAdminApiBase('   ', 'production')).toThrow(
      'NEXT_PUBLIC_API_URL must be explicitly configured in production',
    );
  });

  it('rejects localhost, 127.0.0.1, ::1, and non-HTTPS URLs in production', () => {
    expect(() => resolveAdminApiBase('http://localhost:4000/api', 'production')).toThrow(
      'NEXT_PUBLIC_API_URL must use HTTPS in production',
    );
    expect(() => resolveAdminApiBase('https://localhost:4000/api', 'production')).toThrow(
      'NEXT_PUBLIC_API_URL must not point to localhost or loopback in production',
    );
    expect(() => resolveAdminApiBase('https://127.0.0.1:4000/api', 'production')).toThrow(
      'NEXT_PUBLIC_API_URL must not point to localhost or loopback in production',
    );
    expect(() => resolveAdminApiBase('https://[::1]:4000/api', 'production')).toThrow(
      'NEXT_PUBLIC_API_URL must not point to localhost or loopback in production',
    );
    expect(() => resolveAdminApiBase('http://api.referralshop.com/api', 'production')).toThrow(
      'NEXT_PUBLIC_API_URL must use HTTPS in production',
    );
    expect(() => resolveAdminApiBase('not-a-url', 'production')).toThrow(
      'NEXT_PUBLIC_API_URL must be a valid URL in production',
    );
  });

  it('accepts explicit HTTPS production API URL and strips trailing slash', () => {
    expect(resolveAdminApiBase('https://api.referralshop.com/api/', 'production')).toBe(
      'https://api.referralshop.com/api',
    );
  });
});
