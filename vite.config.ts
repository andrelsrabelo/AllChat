import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // Caminhos relativos: em produção o renderer é carregado via file://
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'chrome128',
    sourcemap: false,
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
