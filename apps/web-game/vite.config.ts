import { resolve } from 'path';
import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 5173,
    open: true,
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        admin: resolve(__dirname, 'admin.html'),
        artReview: resolve(__dirname, 'art-review.html'),
        heroReview: resolve(__dirname, 'hero-review.html'),
        soldierReview: resolve(__dirname, 'soldier-review.html'),
        interfaceReview: resolve(__dirname, 'interface-review.html'),
      },
    },
  },
});
