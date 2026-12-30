/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  // The app uses plain <img> tags. Turning the optimizer off also closes its known security holes.
  images: { unoptimized: true },
  // ── Performance: enable gzip/brotli compression
  compress: true,
  // ── Performance: use SWC minifier for faster builds & smaller bundles
  swcMinify: true,
  poweredByHeader: false,
  // pdfkit reads its font files from disk, so it must stay outside the bundle
  experimental: { serverComponentsExternalPackages: ['pdfkit', 'pg'] },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
      ],
    }];
  },
};

module.exports = nextConfig;

