import type { NextConfig } from 'next';
const config: NextConfig = {
  poweredByHeader: false, reactStrictMode: true,
  serverExternalPackages: ['web-push', 'sharp'],
  headers: async () => [{ source: '/:path*', headers: [
    { key: 'x-content-type-options', value: 'nosniff' }, { key: 'x-frame-options', value: 'DENY' }, { key: 'referrer-policy', value: 'strict-origin-when-cross-origin' },
    { key: 'strict-transport-security', value: 'max-age=31536000; includeSubDomains' }, { key: 'permissions-policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' }, { key: 'cross-origin-opener-policy', value: 'same-origin' },
  ] }, { source: '/font/:path*', headers: [{ key: 'cache-control', value: 'public, max-age=31536000, immutable' }] }],
};
export default config;
