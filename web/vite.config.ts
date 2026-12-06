import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  // relative paths so the built app runs from any folder, e.g. https://<user>.github.io/<repo>/
  base: './',
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': 'http://localhost:3001' }, fs: { allow: ['..'] } },
  build: { chunkSizeWarningLimit: 1500 },
});
