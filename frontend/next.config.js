/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  swcMinify: true,
  
  // Performance optimizations
  experimental: {
    optimizeCss: true,
    optimizePackageImports: [
      'lucide-react', 'recharts', 'chart.js', 'framer-motion', 
      '@radix-ui/react-dialog', '@radix-ui/react-dropdown-menu', 
      '@radix-ui/react-select', '@radix-ui/react-toast', 
      '@radix-ui/react-popover', 'react-hook-form', 'zod'
    ],
    turbo: {
      resolveAlias: {
        canvas: './empty-module.ts',
      },
    },
    webpackBuildWorker: true,
    parallelServerCompiles: true,
    parallelServerBuildTraces: true,
    serverComponentsExternalPackages: ['mongoose', 'bcryptjs'],
  },
  
  compiler: {
    removeConsole: process.env.NODE_ENV === 'production',
  },
  
  // Webpack optimizations
  webpack: (config, { dev, isServer }) => {
    // Enhanced caching
    config.cache = { 
      type: 'filesystem',
      cacheDirectory: '.next/cache/webpack',
      buildDependencies: {
        config: [__filename],
      },
      maxAge: 1000 * 60 * 60 * 24 * 7, // 7 days
    };
    
    // Development optimizations
    if (dev) {
      config.watchOptions = {
        poll: false,
        aggregateTimeout: 300,
        ignored: /node_modules/,
      };
      config.optimization.removeAvailableModules = false;
      config.optimization.removeEmptyChunks = false;
      config.optimization.splitChunks = false;
    }
    
    // Production optimizations
    if (!dev) {
      config.optimization = {
        ...config.optimization,
        moduleIds: 'deterministic',
        usedExports: true,
        sideEffects: false,
        splitChunks: {
          chunks: 'all',
          minSize: 20000,
          maxSize: 244000,
          cacheGroups: {
            default: false,
            vendors: false,
            framework: {
              name: 'framework',
              chunks: 'all',
              test: /[\\/]node_modules[\\/](react|react-dom|next)[\\/]/,
              priority: 40,
              enforce: true,
            },
            radix: {
              name: 'radix',
              test: /[\\/]node_modules[\\/]@radix-ui[\\/]/,
              priority: 35,
              reuseExistingChunk: true,
            },
            charts: {
              name: 'charts',
              test: /[\\/]node_modules[\\/](recharts|chart\.js|react-chartjs-2)[\\/]/,
              priority: 30,
              reuseExistingChunk: true,
            },
            lib: {
              test: /[\\/]node_modules[\\/]/,
              name(module) {
                const match = module.context.match(/[\\/]node_modules[\\/](.*?)([\\/]|$)/);
                return match ? `npm.${match[1].replace('@', '')}` : 'npm';
              },
              priority: 20,
              minChunks: 1,
              reuseExistingChunk: true,
            },
          },
        },
      };
    }
    
    // Tree shaking optimizations
    config.resolve.alias = {
      ...config.resolve.alias,
      'lodash': 'lodash-es',
    };
    
    return config;
  },
  // Image optimization
  images: {
    formats: ['image/webp', 'image/avif'],
    dangerouslyAllowSVG: true,
    contentDispositionType: 'attachment',
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
  },

  // Environment variables
  env: {
    CUSTOM_KEY: process.env.CUSTOM_KEY,
  },

  // Redirects
  async redirects() {
    return [
      {
        source: '/home',
        destination: '/',
        permanent: true,
      },
      {
        source: '/app',
        destination: '/dashboard',
        permanent: true,
      },
      // Plant opens on its equipment register.
      {
        source: '/dashboard/plant',
        destination: '/dashboard/plant/equipment',
        permanent: false,
      },
      // HR screens moved under /dashboard/hr; keep old bookmarks working.
      {
        source: '/dashboard/:section(employees|departments)/:path*',
        destination: '/dashboard/hr/:section/:path*',
        permanent: true,
      },
      {
        source: '/dashboard/hr',
        destination: '/dashboard/hr/employees',
        permanent: false,
      },
      // Organisation settings moved out of the Settings page into their own module.
      {
        source: '/dashboard/settings',
        has: [{ type: 'query', key: 'tab', value: 'organization' }],
        destination: '/dashboard/organization/profile',
        permanent: true,
      },
    ];
  },

  // API rewrites
  async rewrites() {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
    return [
      {
        source: '/api/:path*',
        destination: `${apiUrl}/api/:path*`,
      },
    ];
  },

  // Headers for security and PWA
  async headers() {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
    // socket.io upgrades to a WebSocket on the API origin (http -> ws, https -> wss)
    const apiWsUrl = apiUrl.replace(/^http/, 'ws');
    // Next.js dev tooling (React Refresh) evaluates code; production builds do not
    const devEval = process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : '';
    // Google origins serve Firebase phone auth and its invisible reCAPTCHA
    const contentSecurityPolicy = [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline'${devEval} https://apis.google.com https://www.google.com https://www.gstatic.com`,
      `connect-src 'self' ${apiUrl} ${apiWsUrl} https://*.googleapis.com https://www.google.com`,
      `img-src 'self' data: blob: ${apiUrl}`,
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self' data:",
      // blob:/data: keep in-app file previews (project files, PDFs) working
      "frame-src 'self' blob: data: https://www.google.com https://*.firebaseapp.com",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
    ].join('; ');

    return [
      {
        source: '/sw.js',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=0, must-revalidate',
          },
          {
            key: 'Service-Worker-Allowed',
            value: '/',
          },
        ],
      },
      {
        source: '/manifest.json',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/(.*)',
        headers: [
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(self)',
          },
          {
            key: 'Content-Security-Policy',
            value: contentSecurityPolicy,
          },
        ],
      },
    ];
  },

  // Output configuration
  output: 'standalone',
  compress: true,
  poweredByHeader: false,
  generateEtags: false,
  pageExtensions: ['tsx', 'ts'],
  trailingSlash: false,

  // TypeScript configuration
  typescript: {
    ignoreBuildErrors: false,
    tsconfigPath: './tsconfig.json',
  },

  // Development indicators
  devIndicators: {
    buildActivity: true,
    buildActivityPosition: 'bottom-right',
  },
};

if (process.env.ANALYZE === 'true') {
  const withBundleAnalyzer = require('@next/bundle-analyzer')({
    enabled: true,
  });
  module.exports = withBundleAnalyzer(nextConfig);
} else {
  module.exports = nextConfig;
}