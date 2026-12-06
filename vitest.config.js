import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  test: {
    environment: 'jsdom',
    clearMocks: true,
    restoreMocks: true,
    include: [
      'src/pages/stock/Stock.add-product.test.jsx',
      'src/pages/stock/Stock.add-product.integration.test.jsx',
      'src/pages/auth/signupRouting.test.jsx',
      'src/pages/auth/signupClosure.test.jsx',
      'src/lib/securityLogger.test.jsx',
      'src/lib/rateLimiter.test.js',
      'src/context/DataContext.stock.test.jsx'
    ]
  }
})
