import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      // "@/..." = "src/..." (aceeași convenție o folosesc shadcn/ui și Magic UI)
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    build: {
      // Fișierul cu harta (MapLibre) are ~1,1 MB și nu are rost să fie spart mai departe;
      // e deja încărcat separat (lazy) în App.tsx.
      chunkSizeWarningLimit: 1200,
    },
    server: {
      // În dezvoltare, /api merge prin proxy la backend-ul .NET. Pentru browser totul e
      // același domeniu, deci cookie-ul de autentificare funcționează fără setări CORS.
      proxy: { '/api': { target: env.BACKEND_URL || 'http://localhost:5000', changeOrigin: true } },
    },
  }
})
