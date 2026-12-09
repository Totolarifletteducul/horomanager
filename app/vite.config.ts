import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// http://localhost:5173
export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    // En développement, /api/... est transmis à l'API PHP (Docker, port 8000)
    proxy: {
      '/api': 'http://localhost:8000',
    },
  },
})
