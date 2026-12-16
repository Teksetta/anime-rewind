import { defineConfig } from 'vite';
// base './' so the built site works from any folder or subdomain without changes
export default defineConfig({ base: './', build: { outDir: 'dist', assetsInlineLimit: 0, chunkSizeWarningLimit: 900 } });
