/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'

// Redirections vers Docker, communes au mode développement et au mode « preview »
const proxy = {
  '/api': 'http://localhost:8000',
  // Le service PowerSync passe aussi par ici (même adresse que l'app) :
  // certains navigateurs intégrés bloquent les appels vers un autre port.
  // En production, Caddy fera la même chose.
  '/powersync': {
    target: 'http://localhost:8080',
    changeOrigin: true,
    ws: true,
    rewrite: (chemin: string) => chemin.replace(/^\/powersync/, ''),
  },
}

export default defineConfig({
  plugins: [
    vue(),
    // Hors-ligne complet : après une première visite, l'app (pages, police,
    // moteur SQLite) est gardée par le navigateur et s'ouvre sans réseau.
    // Actif dans la version construite (npm run build puis npm run preview).
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icone.svg'],
      manifest: {
        name: 'HoroManager Pro',
        short_name: 'HoroManager',
        description: "Gestion d'atelier SAV horloger",
        lang: 'fr',
        theme_color: '#1f4e79',
        background_color: '#f6f5f2',
        display: 'standalone',
        icons: [{ src: 'icone.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,woff2,wasm}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/powersync\//],
      },
    }),
  ],
  server: { port: 5173, proxy },
  preview: { port: 4173, proxy },
  // PowerSync contient des « web workers » et du WebAssembly (SQLite) :
  // Vite ne doit pas les pré-assembler (recommandation officielle PowerSync).
  optimizeDeps: { exclude: ['@powersync/web'] },
  worker: { format: 'es' },
  test: {
    environment: 'happy-dom',
    include: ['src/tests/**/*.test.ts'],
  },
})
