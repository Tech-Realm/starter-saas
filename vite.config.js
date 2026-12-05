import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const api = `http://127.0.0.1:${process.env.API_PORT || 8787}`;

export default defineConfig({
  root: 'web',
  plugins: [react()],
  server: {
    port: Number(process.env.PORT || 5173),
    strictPort: true,
    proxy: { '/api': api, '/mock-checkout': api },
  },
  build: { outDir: 'dist', emptyOutDir: true },
});
