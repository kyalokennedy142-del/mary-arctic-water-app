import { createRoot } from 'react-dom/client'
// ✅ HashRouter for GitHub Pages compatibility
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import './index.css'

// ✅ SENTRY IMPORT
import { Sentry } from './sentry'

// Context & Providers
import { DataProvider } from '@/context/DataContext'
import { AuthProvider } from '@/context/AuthContext'

// ✅ Navbar Component (standalone, sticky top)
import Navbar from '@/components/Navbar'

// ✅ Protected Route Component
import ProtectedRoute from '@/components/ProtectedRoute'

// ✅ Debug Panel (visible in dev mode)
import DebugPanel from '@/components/DebugPanel'

// ✅ EAGER LOAD: All pages (fixes hanging on browser refresh)
import Login from '@/pages/auth/Login'

import ForgotPassword from '@/pages/auth/ForgotPassword'
import ResetPassword from '@/pages/auth/ResetPassword'
import Dashboard from '@/pages/Dashboard'
import Customers from '@/pages/customers/Customers'
import Stock from '@/pages/stock/Stock'
import Sales from '@/pages/sales/Sales'
import Reports from '@/pages/reports/Reports'

// Create QueryClient for React Query
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60, // Cache for 1 minute
      retry: 1
    }
  }
})

createRoot(document.getElementById('root')).render(
  // ✅ REMOVED <StrictMode> to prevent Supabase lock conflicts in dev
  // ✅ WRAPPED WITH SENTRY ERROR BOUNDARY
  <Sentry.ErrorBoundary fallback={<p className="p-8 text-center text-red-500 font-semibold">An unexpected error occurred. Please refresh the page.</p>}>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <DataProvider>
          <HashRouter>
            <Navbar />
            <main className="min-h-screen bg-background">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
                <Routes>
                  {/* ✅ Public Auth Routes */}
                  <Route path="/login" element={<Login />} />
                  <Route path="/signup" element={<Navigate to="/login" replace />} />
                  <Route path="/forgot-password" element={<ForgotPassword />} />
                  <Route path="/reset-password" element={<ResetPassword />} />
                  
                  <Route path="/" element={
                    <ProtectedRoute>
                      <Navigate to="/dashboard" replace />
                    </ProtectedRoute>
                  } />
                  <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
                  <Route path="/customers" element={<ProtectedRoute><Customers /></ProtectedRoute>} />
                  <Route path="/stock" element={<ProtectedRoute><Stock /></ProtectedRoute>} />
                  <Route path="/sales" element={<ProtectedRoute><Sales /></ProtectedRoute>} />
                  <Route path="/reports" element={<ProtectedRoute><Reports /></ProtectedRoute>} />
                  
                  {/* ✅ 404 */}
                  <Route path="*" element={<Navigate to="/dashboard" replace />} />
                </Routes>
              </div>
            </main>
            <Toaster position="top-right" richColors closeButton />
            {/* ✅ Debug Panel for troubleshooting */}
            <DebugPanel />
          </HashRouter>
        </DataProvider>
      </AuthProvider>
    </QueryClientProvider>
  </Sentry.ErrorBoundary>
)

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js')
      .then((registration) => {
        console.log('Service Worker registered:', registration);
      })
      .catch((error) => {
        console.error('Service Worker registration failed:', error);
      });
  });
}