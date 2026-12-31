import { defineConfig } from 'vite';
import { resolve } from 'node:path';
export default defineConfig({
  root: 'web',
  build: { outDir: '../dist', emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 900, rollupOptions: { input: { index: resolve('web/index.html'), app: resolve('web/app.html') } } },
  server: { port: 5199, strictPort: true, proxy: { '/api/': { target: 'http://127.0.0.1:8099', changeOrigin: false } } },
});
