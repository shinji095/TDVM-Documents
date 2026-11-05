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
        assetsPreview: resolve(__dirname, 'assets-preview.html'),
        artReview: resolve(__dirname, 'art-review.html'),
      },
    },
  },
});
