import { createElement } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import ResetPassword from './ResetPassword'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  authListeners: [],
  exchangeCodeForSession: vi.fn(),
  setSession: vi.fn(),
  updateUser: vi.fn(),
  signOut: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn()
}))

vi.mock('@/lib/supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: mocks.getSession,
      onAuthStateChange: vi.fn((listener) => {
        const entry = { listener, active: true }
        mocks.authListeners.push(entry)
        return {
          data: {
            subscription: {
              unsubscribe: () => { entry.active = false }
            }
          }
        }
      }),
      exchangeCodeForSession: mocks.exchangeCodeForSession,
      setSession: mocks.setSession,
      updateUser: mocks.updateUser,
      signOut: mocks.signOut
    }
  }
}))

vi.mock('sonner', () => ({
  toast: {
    error: mocks.toastError,
    success: mocks.toastSuccess
  }
}))

function emit(event, session = null) {
  act(() => {
    mocks.authListeners
      .filter(entry => entry.active)
      .forEach(entry => entry.listener(event, session))
  })
}

function renderResetPage() {
  return render(createElement(MemoryRouter, { initialEntries: ['/reset-password'] },
    createElement(Routes, null,
      createElement(Route, { path: '/reset-password', element: createElement(ResetPassword) }),
      createElement(Route, { path: '/forgot-password', element: createElement('p', null, 'Forgot Password page') }),
      createElement(Route, { path: '/login', element: createElement('p', null, 'Login page') })
    )
  ))
}

describe('ResetPassword PKCE integration', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
    mocks.getSession.mockReset()
    mocks.getSession.mockResolvedValue({ data: { session: null }, error: null })
    mocks.updateUser.mockReset()
    mocks.updateUser.mockResolvedValue({ error: null })
    mocks.signOut.mockReset()
    mocks.signOut.mockResolvedValue({ error: null })
    mocks.toastError.mockReset()
    mocks.toastSuccess.mockReset()
  })

  afterEach(() => {
    cleanup()
    emit('SIGNED_OUT')
    window.sessionStorage.clear()
    vi.restoreAllMocks()
    window.history.replaceState({}, '', '/#/reset-password')
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('shows the form for a valid recovery session without manually exchanging credentials', async () => {
    let resolveSession
    mocks.getSession.mockReturnValue(new Promise(resolve => {
      resolveSession = resolve
    }))

    renderResetPage()

    expect(screen.getByText('Validating your reset link...')).toBeTruthy()
    emit('PASSWORD_RECOVERY', { user: { id: 'recovery-user' } })
    await act(async () => resolveSession({
      data: { session: { user: { id: 'recovery-user' } } },
      error: null
    }))

    await waitFor(() => expect(screen.getByRole('heading', { name: 'New Password' })).toBeTruthy())
    expect(mocks.getSession).toHaveBeenCalledOnce()
    expect(mocks.exchangeCodeForSession).not.toHaveBeenCalled()
    expect(mocks.setSession).not.toHaveBeenCalled()
  })

  it('cleans a recovery callback only after session processing and preserves unrelated URL state', async () => {
    let resolveSession
    mocks.getSession.mockReturnValue(new Promise(resolve => {
      resolveSession = resolve
    }))
    window.history.replaceState(
      {},
      '',
      '/?code=recovery-code&campaign=spring&type=recovery#/reset-password'
    )
    const replaceState = vi.spyOn(window.history, 'replaceState')

    renderResetPage()
    await waitFor(() => expect(mocks.getSession).toHaveBeenCalledOnce())

    expect(window.location.search).toContain('code=recovery-code')
    expect(replaceState).not.toHaveBeenCalled()

    emit('PASSWORD_RECOVERY', { user: { id: 'recovery-user' } })
    await act(async () => resolveSession({
      data: { session: { user: { id: 'recovery-user' } } },
      error: null
    }))

    await screen.findByRole('heading', { name: 'New Password' })
    expect(replaceState).toHaveBeenCalledOnce()
    expect(window.location.search).toBe('?campaign=spring')
    expect(window.location.hash).toBe('#/reset-password')
  })

  it('shows a request-new-link state when no recovery session exists', async () => {
    renderResetPage()
    emit('INITIAL_SESSION')

    expect(await screen.findByRole('heading', { name: /Reset Link Invalid or Expired/ })).toBeTruthy()
    expect(screen.getByText(/may have expired or already been used/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Request a New Link' })).toBeTruthy()
  })

  it('shows the invalid-link state for an expired or rejected recovery session', async () => {
    mocks.getSession.mockResolvedValue({
      data: { session: null },
      error: null
    })
    window.history.replaceState({}, '', '/?code=expired-code#/reset-password')
    renderResetPage()

    expect(await screen.findByRole('heading', { name: /Reset Link Invalid or Expired/ })).toBeTruthy()
    expect(screen.getByText(/may have expired or already been used/)).toBeTruthy()
    expect(window.location.search).toBe('?code=expired-code')
    expect(window.location.hash).toBe('#/reset-password')
  })

  it('shows a recoverable error when session retrieval fails', async () => {
    mocks.getSession.mockRejectedValue(new Error('Internal auth details'))
    renderResetPage()

    expect(await screen.findByRole('heading', { name: 'Unable to Verify Reset Link' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try Again' })).toBeTruthy()
    expect(screen.getByText(/We could not verify your recovery session/)).toBeTruthy()
    expect(screen.queryByText('Internal auth details')).toBeNull()
  })

  it('preserves the recovery URL when setSession fails', async () => {
    mocks.setSession.mockResolvedValue({ data: { session: null }, error: new Error('bad token') })
    window.history.replaceState({}, '', '/?campaign=spring#/reset-password#access_token=fake-access&refresh_token=fake-refresh&type=recovery')
    const replaceState = vi.spyOn(window.history, 'replaceState')
    renderResetPage()

    expect(await screen.findByRole('heading', { name: /Reset Link Invalid or Expired/ })).toBeTruthy()
    expect(replaceState).not.toHaveBeenCalled()
    expect(window.location.hash).toContain('access_token=fake-access')
  })
  it('preserves a PKCE callback code when getSession returns an error', async () => {
    mocks.getSession.mockResolvedValue({ data: { session: null }, error: new Error('session lookup failed') })
    window.history.replaceState({}, '', '/?code=expired-code#/reset-password')
    renderResetPage()

    expect(await screen.findByRole('heading', { name: /Unable to Verify Reset Link/ })).toBeTruthy()
    expect(window.location.search).toBe('?code=expired-code')
    expect(window.location.hash).toBe('#/reset-password')
  })

  it('preserves a PKCE callback code when getSession throws', async () => {
    mocks.getSession.mockRejectedValue(new Error('network failure'))
    window.history.replaceState({}, '', '/?code=expired-code#/reset-password')
    renderResetPage()

    expect(await screen.findByRole('heading', { name: /Unable to Verify Reset Link/ })).toBeTruthy()
    expect(window.location.search).toBe('?code=expired-code')
    expect(window.location.hash).toBe('#/reset-password')
  })

  it('does not allow an ordinary authenticated session to open the reset form', async () => {
    const session = { user: { id: 'signed-in-user' } }
    mocks.getSession.mockResolvedValue({ data: { session }, error: null })
    window.history.replaceState({}, '', '/?campaign=spring#/reset-password')
    const replaceState = vi.spyOn(window.history, 'replaceState')
    renderResetPage()
    emit('INITIAL_SESSION', session)

    expect(await screen.findByRole('heading', { name: /Reset Link Invalid or Expired/ })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'New Password' })).toBeNull()
    expect(replaceState).not.toHaveBeenCalled()
    expect(window.location.search).toBe('?campaign=spring')
  })

  it('keeps a valid recovery session usable when URL cleanup fails', async () => {
    mocks.getSession.mockResolvedValue({
      data: { session: { user: { id: 'recovery-user' } } },
      error: null
    })
    window.history.replaceState({}, '', '/?code=recovery-code#/reset-password')
    const replaceState = vi.spyOn(window.history, 'replaceState').mockImplementation(() => {
      throw new Error('History API unavailable')
    })
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    renderResetPage()
    emit('PASSWORD_RECOVERY', { user: { id: 'recovery-user' } })

    expect(await screen.findByRole('heading', { name: 'New Password' })).toBeTruthy()
    expect(replaceState).toHaveBeenCalledOnce()
    expect(consoleError).toHaveBeenCalledWith('Unable to clean recovery credentials from the URL.')
  })

  it('times out a session lookup that never settles', async () => {
    vi.useFakeTimers()
    mocks.getSession.mockReturnValue(new Promise(() => {}))
    renderResetPage()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000)
    })

    expect(screen.getByRole('heading', { name: 'Unable to Verify Reset Link' })).toBeTruthy()
  })

  it('navigates to Forgot Password when a new link is requested', async () => {
    renderResetPage()
    emit('INITIAL_SESSION')
    await screen.findByRole('heading', { name: /Reset Link Invalid or Expired/ })

    fireEvent.click(screen.getByRole('button', { name: 'Request a New Link' }))

    expect(await screen.findByText('Forgot Password page')).toBeTruthy()
  })

  it('updates the password, signs out, and navigates to login on success', async () => {
    await openRecoveryForm()
    fillPasswordForm()

    fireEvent.click(screen.getByRole('button', { name: 'Update Password' }))

    expect(await screen.findByText('Login page')).toBeTruthy()
    expect(mocks.updateUser).toHaveBeenCalledOnce()
    expect(mocks.updateUser).toHaveBeenCalledWith({ password: 'new-password' })
    expect(mocks.signOut).toHaveBeenCalledOnce()
    expect(mocks.toastSuccess).toHaveBeenCalledWith('Password updated successfully.')
  })

  it('does not sign out or report success when the password update fails', async () => {
    mocks.updateUser.mockResolvedValue({ error: new Error('Update rejected') })
    await openRecoveryForm()
    fillPasswordForm()

    fireEvent.click(screen.getByRole('button', { name: 'Update Password' }))

    await waitFor(() => {
      expect(mocks.toastError).toHaveBeenCalledWith('Unable to update password. Please try again.')
    })
    expect(mocks.signOut).not.toHaveBeenCalled()
    expect(mocks.toastSuccess).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Update Password' })).toBeTruthy()
  })

  it('keeps the password-updated success visible and offers login when sign-out returns an error', async () => {
    mocks.signOut.mockResolvedValue({ error: new Error('Sign-out rejected') })
    await openRecoveryForm()
    fillPasswordForm()

    fireEvent.click(screen.getByRole('button', { name: 'Update Password' }))

    expect(await screen.findByRole('heading', { name: 'Password Updated' })).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('Your password was updated successfully.')
    expect(screen.getByText(/could not sign you out automatically/)).toBeTruthy()
    expect(mocks.toastSuccess).toHaveBeenCalledWith('Password updated successfully.')
    expect(mocks.toastError).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Continue to Login' }))
    expect(await screen.findByText('Login page')).toBeTruthy()
  })

  it('keeps password-update success when sign-out throws', async () => {
    mocks.signOut.mockRejectedValue(new Error('Sign-out unavailable'))
    await openRecoveryForm()
    fillPasswordForm()

    fireEvent.click(screen.getByRole('button', { name: 'Update Password' }))

    expect(await screen.findByRole('heading', { name: 'Password Updated' })).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('Your password was updated successfully.')
    expect(screen.getByRole('button', { name: 'Continue to Login' })).toBeTruthy()
    expect(mocks.toastError).not.toHaveBeenCalled()
  })

  it('does not submit duplicate password updates after repeated clicks', async () => {
    let resolveUpdate
    mocks.updateUser.mockReturnValue(new Promise(resolve => {
      resolveUpdate = resolve
    }))
    await openRecoveryForm()
    fillPasswordForm()
    const submitButton = screen.getByRole('button', { name: 'Update Password' })

    fireEvent.click(submitButton)
    fireEvent.click(submitButton)

    expect(mocks.updateUser).toHaveBeenCalledOnce()
    await act(async () => resolveUpdate({ error: null }))
    expect(await screen.findByText('Login page')).toBeTruthy()
    expect(mocks.updateUser).toHaveBeenCalledOnce()
  })
})

async function openRecoveryForm() {
  const session = { user: { id: 'recovery-user' } }
  mocks.getSession.mockResolvedValue({ data: { session }, error: null })
  renderResetPage()
  emit('PASSWORD_RECOVERY', session)
  await screen.findByRole('heading', { name: 'New Password' })
}

function fillPasswordForm() {
  const [passwordInput, confirmationInput] = screen.getAllByPlaceholderText('••••••••')
  fireEvent.change(passwordInput, { target: { value: 'new-password' } })
  fireEvent.change(confirmationInput, { target: { value: 'new-password' } })
}
