import path from 'node:path';
import { fileURLToPath } from 'node:url';
import withBundleAnalyzer from '@next/bundle-analyzer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Removed static export to allow dynamic App Router routes such as Clerk sign-in
  trailingSlash: false, // Explicitly set to false to prevent redirect loops
  outputFileTracingRoot: __dirname, // Pin tracing to this project (stray home-dir package.json/node_modules confuse root inference and livelock builds)
  poweredByHeader: false,
  images: {
    unoptimized: true
  },
  eslint: {
    // ESLint errors in legacy code fail the build; lint runs separately via `npm run lint`.
    ignoreDuringBuilds: true
  },
  env: {
    NEXT_PUBLIC_CLERK_UI_VERSION: process.env.NEXT_PUBLIC_CLERK_UI_VERSION || '1.25.5'
  },
};

export default process.env.ANALYZE === 'true'
  ? withBundleAnalyzer({ enabled: true })(nextConfig)
  : nextConfig;
