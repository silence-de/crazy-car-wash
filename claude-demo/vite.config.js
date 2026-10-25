import { defineConfig } from 'vite';

// Relative base so the built game runs from any static folder or file host.
export default defineConfig({
  base: './',
  build: { target: 'es2019', assetsInlineLimit: 0 },
});
