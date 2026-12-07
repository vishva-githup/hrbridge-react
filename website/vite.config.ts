import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// During development the React app (port 5173) sends "/api/..." requests to the
// mail server (port 5000). In production the same server serves both.
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': 'http://localhost:5000' } },
})
