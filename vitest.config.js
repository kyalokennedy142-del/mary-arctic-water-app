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
      'src/context/AuthContext.test.jsx',
      'src/components/ProtectedRoute.test.jsx',
      'src/pages/auth/ForgotPassword.recovery.test.jsx',
      'src/pages/auth/ResetPassword.recovery.test.jsx',
      'src/pages/auth/signupRouting.test.jsx',
      'src/pages/auth/signupClosure.test.jsx',
      'src/lib/auth/recoveryRedirect.test.js',
      'src/lib/supabaseClient.recovery.test.js',
      'src/lib/supabaseRecoveryPkce.test.js',
      'src/lib/securityLogger.test.jsx',
      'src/lib/rateLimiter.test.js',
      'src/context/DataContext.stock.test.jsx',
      'src/lib/salesAtomic.test.js',
      'src/lib/stockCostPrice.test.js',
      'src/pages/stock/Stock.costprice.test.jsx'
    ]
  }
})
