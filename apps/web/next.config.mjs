import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Only these non-secret switches are embedded into the UI and the web bridge.
  env: {
    NEXT_PUBLIC_GUEST_LEARNING_MODE: process.env.GUEST_LEARNING_MODE ?? 'on',
    NEXT_PUBLIC_GUEST_EXAM_MODE: process.env.GUEST_EXAM_MODE ?? 'on',
  },
  reactStrictMode: true,
  output: 'standalone',
  // QA builds can avoid an output held by an older preview process.
  distDir: process.env.FRONTEND_BUILD_DIR || '.next',
  experimental: {
    outputFileTracingRoot: path.join(__dirname, '../../'),
  },
};

export default nextConfig;
