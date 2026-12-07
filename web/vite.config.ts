import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The web client talks to the Django API through a same-origin proxy (like
// instagram.com/api/v1/... does), while media comes straight from the CDN origin.
export default defineConfig({
  plugins: [react()],
  // @stories/undo-redo is linked from ../packages: give it this app's copy of React
  resolve: { dedupe: ['react'] },
  server: {
    port: 5173,
    fs: { allow: ['.', '../packages/undo-redo'] },
    host: true,
    proxy: { '/api': 'http://localhost:8000' },
  },
})
