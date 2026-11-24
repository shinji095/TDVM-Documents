import { resolve } from 'path';
import { defineConfig } from 'vite';

export default defineConfig({
  // The battle engine is shared with the API and lives outside this app; the client compiles its source.
  resolve: { alias: { '@tdvm/battle-engine': resolve(__dirname, '../../packages/battle-engine/src/index.ts') } },
  server: {
    port: 5173,
    open: true,
    fs: { allow: ['.', resolve(__dirname, '../../docs/GAME_CONFIG.seed.json'), resolve(__dirname, '../../packages/battle-engine')] },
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
        unitLab: resolve(__dirname, 'unit-lab.html'),
        battleReview: resolve(__dirname, 'battle-review.html'),
        worldReview: resolve(__dirname, 'world-review.html'),
      },
    },
  },
});
