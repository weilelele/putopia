import type { NextConfig } from "next";
import { EXPLORE_VOTES_HREF } from './src/lib/worlds-navigation'

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ['ffmpeg-static'],
  outputFileTracingIncludes: {
    '/api/signals/playback': ['node_modules/ffmpeg-static/ffmpeg'],
    '/api/share/explore/[taskId]': ['src/assets/fonts/*.ttf'],
  },
  async redirects() {
    return [
      { source: '/signal', destination: EXPLORE_VOTES_HREF, permanent: true },
      // Previously shared observation links open the dialog on Worlds.
      { source: '/worlds/:id((?!(?:live|submit|revision)(?:/|$))[^/]+)', destination: '/worlds?observation=:id', permanent: true },
    ]
  },
  async rewrites() {
    return [
      // Dreamcatcher scenes prototype: a static page exported into
      // public/dreamcatcher from the standalone dreamcatcher project.
      { source: '/dreamcatcher', destination: '/dreamcatcher/index.html' },
      // Weile Yang's personal homepage: a static page in public/will.
      { source: '/will', destination: '/will/index.html' },
    ]
  },
  async headers() {
    return [
      {
        source: '/sw.js',
        headers: [
          {
            key: 'Content-Type',
            value: 'application/javascript; charset=utf-8',
          },
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Service-Worker-Allowed',
            value: '/',
          },
        ],
      },
    ]
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    qualities: [60, 75],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.supabase.co',
        pathname: '/storage/v1/object/public/**',
      },
    ],
  },
  experimental: {
    // Primary navigation is tab-like. Keep recently visited dynamic page
    // segments in the client router cache so returning to a tab does not
    // immediately repeat its RSC request and server-side reads.
    staleTimes: {
      dynamic: 300,
      static: 300,
    },
    serverActions: {
      bodySizeLimit: '10mb',
    },
  },
};

export default nextConfig;
