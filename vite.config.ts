import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
  preview: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
  build: {
    target: 'esnext',
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('pixi.js')) {
              return 'vendor-pixi';
            }
            if (id.includes('peerjs')) {
              return 'vendor-peerjs';
            }
            if (id.includes('three')) {
              return 'vendor-three';
            }
            if (id.includes('lucide')) {
              return 'vendor-lucide';
            }
            return 'vendor-common';
          }
        },
      },
    },
  },
});
