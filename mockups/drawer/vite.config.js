import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
// The drawer mock builds on its own: npx vite build --config mockups/drawer/vite.config.js
// It does not take the app public folder; copy the studio logos it names (public/data/studios) into dist/data/studios.
const here = fileURLToPath(new URL('.', import.meta.url));
export default defineConfig({ root: here, base: './', publicDir: false, build: { outDir: 'dist', emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 1200 } });
