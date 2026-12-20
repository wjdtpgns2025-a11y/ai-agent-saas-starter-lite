import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // The Lite edition is stateless: no database, no auth, no billing.
  // It deploys to Vercel as-is with `next build`.
};

export default nextConfig;
