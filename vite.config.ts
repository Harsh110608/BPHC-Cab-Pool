import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: '/BPHC-Cab-Pool/',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script',
      includeAssets: [
        'apple-touch-icon.png',
        'pwa-192x192.png',
        'pwa-512x512.png',
        'jarvis-core.png',
        'push-sw.js',
        'botanical/dark-left.png',
        'botanical/dark-right.png',
        'botanical/light-left.png',
        'botanical/light-right.png',
      ],
      manifest: {
        name: 'BPHC Cab Pool',
        short_name: 'BPHC Cabs',
        description: 'Safe campus cab sharing exclusively for BITS Pilani Hyderabad students.',
        start_url: '/BPHC-Cab-Pool/',
        scope: '/BPHC-Cab-Pool/',
        display: 'standalone',
        theme_color: '#050814',
        background_color: '#050814',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        importScripts: ['push-sw.js'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        navigateFallback: '/BPHC-Cab-Pool/index.html',
        // Never intercept Google/Supabase OAuth callback parameters (?code= / ?error= / ?state=)
        navigateFallbackDenylist: [/[?&](?:code|error|error_description|state)=/],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/.*\.supabase\.co\/.*/i,
            handler: 'NetworkOnly',
          },
          {
            urlPattern: /^https:\/\/accounts\.google\.com\/.*/i,
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom'],
          supabase: ['@supabase/supabase-js'],
        },
      },
    },
  },
})
