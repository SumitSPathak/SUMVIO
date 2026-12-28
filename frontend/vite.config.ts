import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => ({
  envDir: '..',
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/react-dom/')) return 'react-dom';
          if (id.includes('/node_modules/@pdf-lib/') || id.includes('/node_modules/pako/'))
            return 'pdf-fonts';
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:' + (loadEnv(mode, '..', 'API_').API_PORT || 4000),
        changeOrigin: true,
      },
    },
  },
}));
