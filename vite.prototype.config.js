// Builds the clickable storefront PROTOTYPE as one self-contained page (see README, "Prototype").
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  publicDir: false,
  build: { outDir: 'dist-prototype', emptyOutDir: true, sourcemap: false, chunkSizeWarningLimit: 2000, rollupOptions: { output: { inlineDynamicImports: true } } },
});
