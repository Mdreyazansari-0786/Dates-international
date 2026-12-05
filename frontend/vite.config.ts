import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('../shared', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: { port: 5173, host: true, fs: { allow: ['..'] } },
  preview: { port: 4173, host: true },
  build: {
    target: 'es2022',
    // No manual chunks: Rollup keeps the small Firestore "lite" reader (public catalogue) apart from the full
    // SDK (sign-in, live bag, functions), which pages load on demand (see src/lib/session.ts). Storage is
    // imported only by the admin panel, so it stays in the admin's own chunk.
  },
});
