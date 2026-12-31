import { defineConfig } from 'vite';
export default defineConfig({
  root: 'web',
  build: { outDir: '../dist', emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  server: { port: 5199, strictPort: true, proxy: { '/api/': { target: 'http://127.0.0.1:8099', changeOrigin: false } } },
});
