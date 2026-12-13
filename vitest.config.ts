import { defineConfig } from 'vitest/config';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  resolve: {
    alias: {
      '@mecraft/core-bridge': fileURLToPath(new URL('./packages/core-bridge/src/index.ts', import.meta.url)),
      '@mecraft/photo-core': fileURLToPath(new URL('./packages/photo-core/src/index.ts', import.meta.url)),
      '@mecraft/studio-shell/styles.css': fileURLToPath(new URL('./packages/studio-shell/src/styles/shell.css', import.meta.url)),
      '@mecraft/studio-shell/shell.css': fileURLToPath(new URL('./packages/studio-shell/src/styles/shell.css', import.meta.url)),
      '@mecraft/studio-shell': fileURLToPath(new URL('./packages/studio-shell/src/index.ts', import.meta.url)),
      '@mecraft/ui-tokens': fileURLToPath(new URL('./packages/ui-tokens/src/index.ts', import.meta.url)),
    },
  },
  test: {
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      '.cache/**',
      'launcher/**',
      'mecraft/**',
      'mepdf/**',
      'mephoto/**',
      'melight/**',
      'mevector/**',
      'mefilm/**',
      'memotion/**',
      'medesign/**',
      'meaudio/**',
      'medoc/**',
      'me3d/**',
      'mesheet/**',
      'medeck/**',
    ],
  },
});
