import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
const icon = (src, sizes, purpose = 'any') => ({ src, sizes, type: 'image/png', purpose })
export default defineConfig({
  root: 'client',
  build: { outDir: '../dist', emptyOutDir: true },
  server: { port: 5173, proxy: { '/api': 'http://127.0.0.1:4000' } },
  plugins: [react(), VitePWA({
    registerType: 'autoUpdate',
    injectRegister: 'script-defer',
    includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
    manifest: {
      id: '/', name: 'هدايا هوم | Hadaya Home', short_name: 'هدايا هوم', description: 'نظام مبيعات هدايا هوم',
      lang: 'ar', dir: 'rtl', start_url: '/', scope: '/', display: 'standalone', background_color: '#FAF6EE', theme_color: '#FAF6EE',
      shortcuts: [{ name: 'البيع', url: '/sell' }, { name: 'لوحة التحكم', url: '/dashboard' }, { name: 'المنتجات', url: '/products' }],
      icons: [icon('/icon-192.png', '192x192'), icon('/icon-512.png', '512x512'), icon('/icon-maskable-512.png', '512x512', 'maskable')]
    },
    // Set here because the plugin only does it for its default injectRegister. Without them a new version waits until every window is closed.
    workbox: { skipWaiting: true, clientsClaim: true, globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2,wasm}'], maximumFileSizeToCacheInBytes: 4e6, navigateFallbackDenylist: [/^\/api\//] }
  })]
})
