import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const isVercel = process.env.VERCEL === '1';

export default defineConfig({
  plugins: [react()],
  base: isVercel ? '/' : '/admin/',
  build: {
    outDir: isVercel ? 'dist' : '../../api/dist/admin',
    emptyOutDir: true
  },
  server: {
    port: 5173,
    proxy: {
      '/api/v1': 'http://127.0.0.1:3001',
      '/api': 'http://localhost:3000',
      '/socket.io': {
        target: 'http://localhost:3000',
        ws: true
      }
    }
  }
});
