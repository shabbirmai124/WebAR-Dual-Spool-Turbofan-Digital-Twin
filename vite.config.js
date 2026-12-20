import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    outDir: 'dist',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three/build/three.core')) return 'three-core';
          if (id.includes('node_modules/three/build/')) return 'three-renderer';
          if (id.includes('node_modules/three/examples/')) return 'three-addons';
        }
      },
      input: {
        main: resolve(__dirname, 'index.html'),
        marker: resolve(__dirname, 'marker.html'),
        printCard: resolve(__dirname, 'print-card.html')
      }
    }
  },
  server: {
    port: 5173,
    host: true
  }
});
