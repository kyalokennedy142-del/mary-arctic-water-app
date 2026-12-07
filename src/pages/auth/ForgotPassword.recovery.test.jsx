import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import ForgotPassword from './ForgotPassword'

const mocks = vi.hoisted(() => ({
  resetPasswordForEmail: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn()
}))

vi.mock('@/lib/supabaseClient', () => ({
  supabase: {
    auth: {
      resetPasswordForEmail: mocks.resetPasswordForEmail
    }
  }
}))

vi.mock('sonner', () => ({
  toast: {
    error: mocks.toastError,
    success: mocks.toastSuccess
  }
}))

function renderForgotPassword() {
  return render(createElement(MemoryRouter, null, createElement(ForgotPassword)))
}

describe('ForgotPassword recovery redirect', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_APP_ORIGIN', window.location.origin)
    mocks.resetPasswordForEmail.mockReset()
    mocks.resetPasswordForEmail.mockResolvedValue({ error: null })
    mocks.toastError.mockReset()
    mocks.toastSuccess.mockReset()
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllEnvs()
    vi.clearAllMocks()
  })

  it('submits the configured same-origin HashRouter callback', async () => {
    renderForgotPassword()
    fireEvent.change(screen.getByPlaceholderText('name@company.com'), {
      target: { value: ' person@example.com ' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send Reset Link' }))

    await waitFor(() => expect(mocks.resetPasswordForEmail).toHaveBeenCalledOnce())
    expect(mocks.resetPasswordForEmail).toHaveBeenCalledWith(
      'person@example.com',
      { redirectTo: `${window.location.origin}/#/reset-password` }
    )
    expect(mocks.toastSuccess).toHaveBeenCalledWith('Reset link sent! Check your email.')
  })

  it('does not request an email when redirect origin configuration is missing', async () => {
    vi.stubEnv('VITE_APP_ORIGIN', '')
    renderForgotPassword()
    fireEvent.change(screen.getByPlaceholderText('name@company.com'), {
      target: { value: 'person@example.com' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send Reset Link' }))

    await waitFor(() => {
      expect(mocks.toastError).toHaveBeenCalledWith(
        'Password recovery is not configured for this deployment.'
      )
    })
    expect(mocks.resetPasswordForEmail).not.toHaveBeenCalled()
  })

  it('does not request an email for an unsafe external redirect origin', async () => {
    vi.stubEnv('VITE_APP_ORIGIN', 'https://attacker.example')
    renderForgotPassword()
    fireEvent.change(screen.getByPlaceholderText('name@company.com'), {
      target: { value: 'person@example.com' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send Reset Link' }))

    await waitFor(() => {
      expect(mocks.toastError).toHaveBeenCalledWith(
        'Password recovery origin configuration is invalid for this site.'
      )
    })
    expect(mocks.resetPasswordForEmail).not.toHaveBeenCalled()
  })
})
