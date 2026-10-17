import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Frontend calls relative /api URLs; Vite forwards them to the Express backend
    proxy: {
      '/api': `http://127.0.0.1:${process.env.BACKEND_PORT || 3001}`,
    },
  },
})
