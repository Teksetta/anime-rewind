// Build for the coming-soon landing page only (npm run build:soon -> dist-soon/). The full app still builds with npm run build.
import { defineConfig } from 'vite';
import { cpSync, renameSync } from 'node:fs';
export default defineConfig({
  base: './',
  publicDir: false,   // the app's public folder holds the catalog and the tape model; this page only needs the sign's sounds
  build: { outDir: 'dist-soon', emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 900, rollupOptions: { input: 'soon.html' } },
  plugins: [{ name: 'coming-soon-files', apply: 'build', closeBundle(){
    cpSync('public/sfx/neon', 'dist-soon/sfx/neon', { recursive: true });
    renameSync('dist-soon/soon.html', 'dist-soon/index.html');
  } }]
});
