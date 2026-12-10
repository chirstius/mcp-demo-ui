import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vuetify from 'vite-plugin-vuetify'

// `npm run dev` forwards the backend routes to a running Mule app, so local UI work
// uses the same config, token and proxy flows as production. Point DEMO_BACKEND at a
// deployed instance, or run the Mule app locally.
const BACKEND = process.env.DEMO_BACKEND ?? 'http://localhost:8081'

export default defineConfig({
  base: './',
  plugins: [vue(), vuetify({ autoImport: true })],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: BACKEND, changeOrigin: true },
      '/mcp': { target: BACKEND, changeOrigin: true },
    },
  },
})
