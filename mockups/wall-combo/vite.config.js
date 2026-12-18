import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
// The tape wall mock builds on its own: npx vite build --config mockups/wall/vite.config.js
// It doesn't take the app's public folder; the page loads the tape from vhs/ beside it (vhs.gltf.json and tex/).
const here = fileURLToPath(new URL('.', import.meta.url));
export default defineConfig({ root: here, base: './', publicDir: false, build: { outDir: 'dist', emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 1200 } });
