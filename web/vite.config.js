import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The browser calls relative /api and /media paths; dev server forwards them to the API.
const API = process.env.API_ORIGIN || 'http://localhost:3100';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    proxy: {
      '/api': { target: API, changeOrigin: true },
      '/media': { target: API, changeOrigin: true },
    },
    allowedHosts: true,
  },
});
