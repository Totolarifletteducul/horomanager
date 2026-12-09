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
      // Le service PowerSync passe aussi par ici (même adresse que l'app) :
      // certains navigateurs intégrés bloquent les appels vers un autre port.
      // En production, Caddy fera la même chose.
      '/powersync': {
        target: 'http://localhost:8080',
        changeOrigin: true,
        ws: true,
        rewrite: (chemin) => chemin.replace(/^\/powersync/, ''),
      },
    },
  },
  // PowerSync contient des « web workers » et du WebAssembly (SQLite) :
  // Vite ne doit pas les pré-assembler (recommandation officielle PowerSync).
  optimizeDeps: {
    exclude: ['@powersync/web'],
  },
  worker: {
    format: 'es',
  },
})
