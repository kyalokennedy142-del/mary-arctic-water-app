// vite.config.js
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'path'
import process from 'node:process'
import { selectRecoveryAppOrigin } from './src/lib/auth/recoveryRedirect.js'

const appConfig = {
  base: '/', // ✅ Correct for Vercel (root path)
  
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'robots.txt', 'assets/icons/*.png'],
      
      manifest: {
        name: 'AquaBiz - Mary Arctic Water',
        short_name: 'AquaBiz',
        description: 'Business management system for Mary Arctic Water',
        theme_color: '#00a8ff',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/', // ✅ Changed from /mary-arctic-water-app/
        orientation: 'portrait-primary',
        icons: [
          {
            src: '/assets/icons/icon-192x192.png', // ✅ Removed /mary-arctic-water-app/ prefix
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable'
          },
          {
            src: '/assets/icons/icon-512x512.png', // ✅ Removed /mary-arctic-water-app/ prefix
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      },
      
      workbox: {
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }
            }
          },
          {
            urlPattern: /^https:\/\/bhbdcdohurkumhonkkwq\.supabase\.co\/.*/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'supabase-api-cache',
              expiration: { maxEntries: 50, maxAgeSeconds: 60 * 60 },
              networkTimeoutSeconds: 10
            }
          }
        ],
        navigateFallback: '/index.html', // ✅ Changed from /mary-arctic-water-app/index.html
        navigateFallbackDenylist: [
          /^\/api\/.*/i, // ✅ Removed /mary-arctic-water-app/ prefix
          /^\/manifest\.json$/i,
          /^\/service-worker\.js$/i
        ]
      },
      
      devOptions: {
        enabled: true,
        type: 'module',
        navigateFallback: '/index.html'
      }
    })

  ],
  
  resolve: {
    alias: {
      // eslint-disable-next-line no-undef
      "@": path.resolve(__dirname, "./src"),
    },
  },
  
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
  
  server: {
    port: 5173,
    open: true
  },
  
  preview: {
    port: 4173,
    open: true
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const recoveryAppOrigin = selectRecoveryAppOrigin({
    configuredOrigin: env.VITE_APP_ORIGIN,
    vercelEnvironment: process.env.VERCEL_ENV,
    vercelPreviewUrl: process.env.VERCEL_URL,
    vercelProductionUrl: process.env.VERCEL_PROJECT_PRODUCTION_URL
  })

  return {
    ...appConfig,
    define: {
      'import.meta.env.VITE_APP_ORIGIN': JSON.stringify(recoveryAppOrigin)
    }
  }
})
