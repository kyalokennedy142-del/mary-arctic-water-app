import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import Login from './Login'
import Navbar from '@/components/Navbar'

const mocks = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
  checkRateLimit: vi.fn(),
  clearLoginAttempts: vi.fn(),
  getRemainingAttempts: vi.fn(),
  logSecurityEvent: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  toastInfo: vi.fn(),
  useAuth: vi.fn()
}))

vi.mock('@/lib/supabaseClient', () => ({
  supabase: {
    auth: {
      signInWithPassword: mocks.signInWithPassword,
      signOut: mocks.signOut
    }
  }
}))

vi.mock('@/lib/rateLimiter', () => ({
  checkRateLimit: mocks.checkRateLimit,
  clearLoginAttempts: mocks.clearLoginAttempts,
  getRemainingAttempts: mocks.getRemainingAttempts
}))

vi.mock('@/lib/securityLogger', () => ({
  logSecurityEvent: mocks.logSecurityEvent,
  SECURITY_EVENTS: {
    LOGIN_SUCCESS: 'SUCCESSFUL_LOGIN',
    LOGIN_FAILED: 'FAILED_LOGIN',
    BRUTE_FORCE: 'BRUTE_FORCE'
  }
}))

vi.mock('sonner', () => ({
  toast: {
    error: mocks.toastError,
    success: mocks.toastSuccess,
    info: mocks.toastInfo
  }
}))

vi.mock('@/context/AuthContext', () => ({
  useAuth: mocks.useAuth
}))

function renderLogin() {
  return render(createElement(MemoryRouter, null, createElement(Login)))
}

function renderNavbar() {
  return render(createElement(MemoryRouter, null, createElement(Navbar)))
}

beforeEach(() => {
  mocks.useAuth.mockReturnValue({ user: null, userRole: null, loading: false })
  mocks.getRemainingAttempts.mockReturnValue(5)
  mocks.checkRateLimit.mockResolvedValue({ allowed: true })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('public signup is not exposed in the interface', () => {
  it('Login page renders no Sign Up control or text', () => {
    renderLogin()
    expect(screen.queryByRole('button', { name: /sign up/i })).toBeNull()
    expect(screen.queryByRole('link', { name: /sign up/i })).toBeNull()
    expect(screen.queryByText(/sign up/i)).toBeNull()
  })

  it('Login page contains no link to /signup', () => {
    renderLogin()
    const signupAnchor = Array.from(document.querySelectorAll('a')).find((anchor) =>
      (anchor.getAttribute('href') || '').includes('/signup')
    )
    expect(signupAnchor).toBeUndefined()
  })

  it('Login page still exposes Sign In and Forgot password', () => {
    renderLogin()
    expect(screen.getByRole('button', { name: 'Sign In' })).toBeTruthy()
    expect(screen.getByText('Forgot password?')).toBeTruthy()
  })

  it('Logged-out Navbar renders no Sign Up control or text', () => {
    renderNavbar()
    expect(screen.queryByRole('button', { name: /sign up/i })).toBeNull()
    expect(screen.queryByText(/sign up/i)).toBeNull()
  })

  it('Logged-out Navbar still exposes Login', () => {
    renderNavbar()
    expect(screen.getAllByText('Login').length).toBeGreaterThan(0)
  })
})