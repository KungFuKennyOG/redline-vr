import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
// one page; `npm run build:single` makes a single self-contained HTML file
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'single' ? [viteSingleFile()] : [],
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist', chunkSizeWarningLimit: 4000, assetsInlineLimit: mode === 'single' ? 100000000 : 4096 },
  server: { host: true, port: 5173 },
}));
