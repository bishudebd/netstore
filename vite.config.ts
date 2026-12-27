import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'icon.svg',
          'icon-maskable.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'offline.html',
        ],
        manifest: {
          id: '/',
          name: 'NEToday Digital Store',
          short_name: 'NEToday',
          description:
            'Affordable Tripura & Northeast India competitive exam guides, MCQ question banks, mock tests, and career templates by BorokFy Technologies.',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait-primary',
          theme_color: '#0B132B',
          background_color: '#FAF9F6',
          lang: 'en-IN',
          categories: ['education', 'books', 'shopping'],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          shortcuts: [
            {
              name: 'Browse Catalogue',
              short_name: 'Catalogue',
              url: '/products',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Search Materials',
              short_name: 'Search',
              url: '/search',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'My Library',
              short_name: 'Library',
              url: '/dashboard',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
          globIgnores: ['**/src/assets/images/**', '**/AdminCharts-*.js', '**/index.html'],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          // Navigation must use the latest Worker-rendered HTML; never serve a stale checkout shell.
          navigateFallback: null,

          runtimeCaching: [
            // Fresh HTML for every online navigation, with an explicit offline page on network failure.
            {
              urlPattern: ({ request, url }) => request.mode === 'navigate' && !url.pathname.startsWith('/api/'),
              handler: 'NetworkOnly',
              options: { precacheFallback: { fallbackURL: '/offline.html' } },
            },
            // Never cache authenticated, payment, download, admin, AI, cron, or PDF traffic
            {
              urlPattern: ({ url }) =>
                url.pathname.startsWith('/api/checkout') ||
                url.pathname.startsWith('/api/payments') ||
                url.pathname.startsWith('/api/webhooks') ||
                url.pathname.startsWith('/api/downloads') ||
                url.pathname.startsWith('/api/auth') ||
                url.pathname.startsWith('/api/admin') ||
                url.pathname.startsWith('/api/ai') ||
                url.pathname.startsWith('/api/cron') ||
                url.pathname.startsWith('/api/storage') ||
                url.pathname.startsWith('/api/orders') ||
                url.pathname.startsWith('/api/entitlements') ||
                url.pathname.startsWith('/api/integrations') ||
                url.pathname.endsWith('.pdf'),
              handler: 'NetworkOnly',
            },
            // Fresh catalogue validation must not turn a stale cached list into a false 404.
            {
              urlPattern: ({ url, request }) => request.cache === 'no-store' &&
                (url.pathname === '/api/products' || url.pathname === '/api/categories'),
              handler: 'NetworkOnly',
            },
            // Public catalog metadata only (skip requests with Authorization header)
            {
              urlPattern: ({ url, request }) =>
                request.method === 'GET' &&
                !request.headers.get('authorization') &&
                (url.pathname === '/api/products' || url.pathname === '/api/categories'),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'netoday-public-catalog',
                networkTimeoutSeconds: 3,
                expiration: {
                  maxEntries: 30,
                  maxAgeSeconds: 60 * 5,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            // Product cover WebP images (fast cache-first with bounded LRU)
            {
              urlPattern: ({ url, request }) =>
                request.destination === 'image' &&
                (url.pathname.endsWith('.webp') ||
                  url.pathname.endsWith('.png') ||
                  url.pathname.endsWith('.jpg')),
              handler: 'CacheFirst',
              options: {
                cacheName: 'netoday-images',
                expiration: {
                  maxEntries: 40,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            // Google Fonts stylesheets
            {
              urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com',
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'google-fonts-stylesheets',
              },
            },
            // Google Fonts files
            {
              urlPattern: ({ url }) => url.origin === 'https://fonts.gstatic.com',
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-webfonts',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    build: {
      target: 'es2020',
      cssMinify: true,
      reportCompressedSize: true,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('react-dom') || id.includes('/react/') || id.includes('scheduler')) {
              return 'react-vendor';
            }
            if (id.includes('firebase') || id.includes('@firebase')) {
              return 'firebase-vendor';
            }
            if (id.includes('lucide-react')) {
              return 'icons-vendor';
            }
            return undefined;
          },
        },
      },
    },
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
