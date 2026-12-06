import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';
import { VitePWA } from 'vite-plugin-pwa';
import { DOCX_MIME } from './src/engines/BrowserFiles.js';

export default defineConfig(({ mode }) => ({
  base: mode === 'standalone' ? '/' : './',
  publicDir: 'web-public',
  plugins: mode === 'standalone' ? [VitePWA({
    registerType: 'autoUpdate',
    scope: '/',
    manifest: {
      id: '/',
      name: 'meDocs Studio — Word & Thai Document Workspace',
      short_name: 'meDocs',
      lang: 'th',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      theme_color: '#0F766E',
      background_color: '#EEF2F6',
      icons: [
        { src: 'icons/medocs-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icons/medocs-512.png', sizes: '512x512', type: 'image/png' },
      ],
      file_handlers: [{
        action: '/',
        accept: { [DOCX_MIME]: ['.docx'], 'text/markdown': ['.md', '.markdown'] },
        launch_type: 'multiple-clients',
      }],
    },
    workbox: {
      cleanupOutdatedCaches: true,
      clientsClaim: true,
      skipWaiting: true,
      globPatterns: ['**/*.{html,js,css,png,woff,woff2,ttf}'],
      navigateFallback: 'index.html',
      runtimeCaching: [
        {
          urlPattern: /^https:\/\/fonts\.googleapis\.com\//,
          handler: 'StaleWhileRevalidate',
          options: { cacheName: 'medocs-google-font-styles' },
        },
        {
          urlPattern: /^https:\/\/fonts\.gstatic\.com\//,
          handler: 'CacheFirst',
          options: {
            cacheName: 'medocs-google-font-files',
            cacheableResponse: { statuses: [0, 200] },
            expiration: { maxEntries: 96, maxAgeSeconds: 60 * 60 * 24 * 365 },
          },
        },
      ],
    },
  })] : [],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@mecraft/core-bridge': fileURLToPath(new URL('../../packages/core-bridge/src/index.ts', import.meta.url)),
      '@mecraft/studio-shell': fileURLToPath(new URL('../../packages/studio-shell/src/index.ts', import.meta.url)),
      '@mecraft/ui-tokens/theme-oled.css': fileURLToPath(new URL('../../packages/ui-tokens/theme-oled.css', import.meta.url)),
      '@mecraft/ui-tokens/tokens.css': fileURLToPath(new URL('../../packages/ui-tokens/tokens.css', import.meta.url)),
      '@mecraft/ui-tokens': fileURLToPath(new URL('../../packages/ui-tokens/src/index.ts', import.meta.url)),
    },
  },
  server: {
    port: 5177,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/target/**'] },
  },
  optimizeDeps: {
    include: ['marked', 'katex', 'pdf-lib'],
    exclude: ['mermaid'],
  },
  build: {
    target: 'esnext',
    sourcemap: false,
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      output: {
        manualChunks: {
          katex: ['katex'],
          jszip: ['jszip'],
          'pdf-lib': ['pdf-lib'],
          marked: ['marked'],
        },
      },
    },
  },
}));
