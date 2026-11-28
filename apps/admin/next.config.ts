import type { NextConfig } from 'next';
import { resolveAdminApiBase } from './app/auth';

if (process.env.NODE_ENV === 'production') {
  resolveAdminApiBase(process.env.NEXT_PUBLIC_API_URL, 'production');
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
};

export default nextConfig;
