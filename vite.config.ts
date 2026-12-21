import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// Hosted HTTPS reverse proxies terminate TLS externally and connect to port 3000 via HTTP.
// For local Wi-Fi mobile testing (Android WebXR / iOS Safari camera), run `npm run dev:https`
// or set VITE_DEV_HTTPS=true to enable @vitejs/plugin-basic-ssl automatically.
const useHttps = process.env.VITE_DEV_HTTPS === 'true' || process.env.VITE_DEV_HTTPS === '1';

export default defineConfig({
  base: './',
  plugins: useHttps ? [basicSsl()] : [],
  build: {
    target: 'es2020',
    outDir: 'dist',
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three/build/three.core')) return 'three-core';
          if (id.includes('node_modules/three/build/')) return 'three-renderer';
          if (id.includes('node_modules/three/examples/')) return 'three-addons';
          if (id.includes('node_modules/qrcode')) return 'qrcode';
        },
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
    strictPort: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
});
