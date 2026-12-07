import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Builds the standalone story editor (demo.html) with relative paths, for the write-up page.
export default defineConfig({
  plugins: [react()],
  base: './',
  resolve: { dedupe: ['react'] },
  build: { outDir: 'dist-demo', emptyOutDir: true, rollupOptions: { input: 'demo.html' } },
})
