import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';

export default function createNextConfig(phase: string): NextConfig {
  const isDev = phase === PHASE_DEVELOPMENT_SERVER;

  return {
    // Isolate next dev output from next build (.next) so concurrent builds never cause ENOENT manifest errors
    distDir: isDev ? '.next-dev' : '.next',
    reactStrictMode: true,
    allowedDevOrigins: [
      'localhost',
      '127.0.0.1',
      '*.run.app',
      '*.europe-west2.run.app',
      'ais-dev-b5q7ujexflorf7ohboe3jq-192123703175.europe-west2.run.app',
      'ais-pre-b5q7ujexflorf7ohboe3jq-192123703175.europe-west2.run.app',
    ],
    eslint: {
      ignoreDuringBuilds: true,
    },
    typescript: {
      ignoreBuildErrors: false,
    },
    // Allow access to remote image placeholder.
    images: {
      remotePatterns: [
        {
          protocol: 'https',
          hostname: 'picsum.photos',
          port: '',
          pathname: '/**', // This allows any path under the hostname
        },
      ],
    },
    output: 'standalone',
    transpilePackages: ['motion'],
    webpack: (config, { dev }) => {
      if (dev) {
        // Use in-memory webpack cache in dev to prevent PackFileCacheStrategy ENOENT rename warnings
        config.cache = { type: 'memory' };
        // HMR is disabled in AI Studio via DISABLE_HMR env var.
        // Do not modify—file watching is disabled to prevent flickering during agent edits.
        if (process.env.DISABLE_HMR === 'true') {
          config.watchOptions = {
            ignored: /.*/,
          };
        }
      }
      return config;
    },
  };
}

