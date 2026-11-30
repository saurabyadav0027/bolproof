import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const shared = fileURLToPath(new URL('../shared', import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@shared': shared } },
  server: {
    port: 5173,
    host: true, // reachable from a phone on the same Wi-Fi
    proxy: { '/api': 'http://localhost:4000' },
    fs: { allow: ['..'] },
  },
});
