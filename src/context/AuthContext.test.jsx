import { createElement } from 'react'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider, useAuth } from './AuthContext'

const mocks = vi.hoisted(() => ({
  authListener: null,
  subscription: { unsubscribe: vi.fn() },
  lookupRole: vi.fn()
}))

vi.mock('@/lib/supabaseClient', () => ({
  supabase: {
    auth: {
      onAuthStateChange: vi.fn((listener) => {
        mocks.authListener = listener
        return { data: { subscription: mocks.subscription } }
      }),
      signOut: vi.fn()
    },
    from: vi.fn(() => {
      let userId
      let signal
      return {
        select: () => ({
          eq: (_column, id) => {
            userId = id
            return {
              abortSignal: (abortSignal) => {
                signal = abortSignal
                return {
                  single: () => mocks.lookupRole(userId, signal)
                }
              }
            }
          }
        })
      }
    })
  }
}))

vi.mock('@/lib/debug', () => ({
  debugAuth: vi.fn(),
  debugAuthError: vi.fn(),
  debugLock: vi.fn(),
  startTiming: vi.fn(),
  endTiming: vi.fn(),
  addTimingEvent: vi.fn()
}))

vi.mock('sonner', () => ({
  toast: { success: vi.fn() }
}))

function AuthState() {
  const { user, userRole, loading, authError } = useAuth()
  return createElement('div', null,
    createElement('span', { 'data-testid': 'user' }, user?.id || 'none'),
    createElement('span', { 'data-testid': 'role' }, userRole || 'none'),
    createElement('span', { 'data-testid': 'loading' }, String(loading)),
    createElement('span', { 'data-testid': 'error' }, authError || '')
  )
}

function renderAuth() {
  return render(createElement(AuthProvider, null, createElement(AuthState)))
}

function emit(event, user) {
  act(() => mocks.authListener(event, user ? { user } : null))
}

function deferred() {
  let resolve
  let reject
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

const makeUser = (id) => ({ id, email: `${id}@example.test` })
const roleResponse = (role) => ({ data: { role }, error: null })

describe('AuthProvider role verification', () => {
  beforeEach(() => {
    mocks.authListener = null
    mocks.lookupRole.mockReset()
    mocks.lookupRole.mockResolvedValue(roleResponse('owner'))
    mocks.subscription.unsubscribe.mockClear()
  })

  afterEach(() => cleanup())

  it.each(['owner', 'attendant'])('loads a valid %s database role', async (role) => {
    mocks.lookupRole.mockResolvedValue(roleResponse(role))
    renderAuth()

    emit('SIGNED_IN', makeUser('user-1'))

    await waitFor(() => {
      expect(screen.getByTestId('role').textContent).toBe(role)
      expect(screen.getByTestId('loading').textContent).toBe('false')
    })
    expect(mocks.lookupRole).toHaveBeenCalledWith('user-1', expect.any(AbortSignal))
  })

  it('starts database verification only after the auth callback returns', async () => {
    const order = []
    mocks.lookupRole.mockImplementation(() => {
      order.push('lookup')
      return Promise.resolve(roleResponse('owner'))
    })
    renderAuth()

    act(() => {
      mocks.authListener('SIGNED_IN', { user: makeUser('user-1') })
      order.push('callback-returned')
    })

    expect(order).toEqual(['callback-returned'])
    await waitFor(() => expect(screen.getByTestId('role').textContent).toBe('owner'))
    expect(order).toEqual(['callback-returned', 'lookup'])
  })

  it.each([
    ['missing profile', { data: null, error: { message: 'No profile' } }],
    ['invalid role', { data: { role: 'admin' }, error: null }],
    ['database error', { data: null, error: { message: 'Database unavailable' } }]
  ])('denies access for a %s', async (_description, response) => {
    mocks.lookupRole.mockResolvedValue(response)
    renderAuth()

    emit('INITIAL_SESSION', makeUser('user-1'))

    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'))
    expect(screen.getByTestId('role').textContent).toBe('none')
    expect(screen.getByTestId('error').textContent).toMatch(/role could not be verified/)
  })

  it('denies access when the profile request rejects due to a network error', async () => {
    mocks.lookupRole.mockRejectedValue(new Error('Network unavailable'))
    renderAuth()

    emit('SIGNED_IN', makeUser('user-1'))

    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'))
    expect(screen.getByTestId('role').textContent).toBe('none')
    expect(screen.getByTestId('error').textContent).toMatch(/role could not be verified/)
  })

  it('aborts a role lookup after the configured timeout and denies access', async () => {
    mocks.lookupRole.mockImplementation((_userId, signal) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    }))
    renderAuth()

    emit('SIGNED_IN', makeUser('user-1'))

    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'), {
      timeout: 5000
    })
    expect(screen.getByTestId('role').textContent).toBe('none')
    expect(screen.getByTestId('error').textContent).toMatch(/role could not be verified/)
  }, 6000)

  it('verifies a role for an initially restored session', async () => {
    mocks.lookupRole.mockResolvedValue(roleResponse('attendant'))
    renderAuth()

    emit('INITIAL_SESSION', makeUser('restored-user'))

    await waitFor(() => expect(screen.getByTestId('role').textContent).toBe('attendant'))
    expect(mocks.lookupRole).toHaveBeenCalledWith('restored-user', expect.any(AbortSignal))
  })

  it('clears the user and role on sign-out', async () => {
    renderAuth()
    emit('SIGNED_IN', makeUser('user-1'))
    await waitFor(() => expect(screen.getByTestId('role').textContent).toBe('owner'))

    emit('SIGNED_OUT')

    expect(screen.getByTestId('user').textContent).toBe('none')
    expect(screen.getByTestId('role').textContent).toBe('none')
    expect(screen.getByTestId('loading').textContent).toBe('false')
  })

  it('does not restore a role when sign-out occurs during lookup', async () => {
    const pending = deferred()
    mocks.lookupRole.mockReturnValue(pending.promise)
    renderAuth()

    emit('SIGNED_IN', makeUser('user-1'))
    await waitFor(() => expect(mocks.lookupRole).toHaveBeenCalledOnce())
    emit('SIGNED_OUT')

    await act(async () => pending.resolve(roleResponse('owner')))

    expect(screen.getByTestId('user').textContent).toBe('none')
    expect(screen.getByTestId('role').textContent).toBe('none')
    expect(screen.getByTestId('loading').textContent).toBe('false')
  })

  it('ignores a stale successful lookup after a newer sign-in', async () => {
    const oldRequest = deferred()
    const newRequest = deferred()
    mocks.lookupRole.mockImplementation((id) => id === 'old-user' ? oldRequest.promise : newRequest.promise)
    renderAuth()

    emit('SIGNED_IN', makeUser('old-user'))
    await waitFor(() => expect(mocks.lookupRole).toHaveBeenCalledOnce())
    emit('SIGNED_IN', makeUser('new-user'))
    await waitFor(() => expect(mocks.lookupRole).toHaveBeenCalledTimes(2))

    await act(async () => newRequest.resolve(roleResponse('attendant')))
    await waitFor(() => expect(screen.getByTestId('role').textContent).toBe('attendant'))
    await act(async () => oldRequest.resolve(roleResponse('owner')))

    expect(screen.getByTestId('user').textContent).toBe('new-user')
    expect(screen.getByTestId('role').textContent).toBe('attendant')
  })

  it('ignores a stale lookup error and keeps the newer role result', async () => {
    const oldRequest = deferred()
    const newRequest = deferred()
    mocks.lookupRole.mockImplementation((id) => id === 'old-user' ? oldRequest.promise : newRequest.promise)
    renderAuth()

    emit('SIGNED_IN', makeUser('old-user'))
    await waitFor(() => expect(mocks.lookupRole).toHaveBeenCalledOnce())
    emit('SIGNED_IN', makeUser('new-user'))
    await waitFor(() => expect(mocks.lookupRole).toHaveBeenCalledTimes(2))

    await act(async () => oldRequest.reject(new Error('Old network failure')))
    expect(screen.getByTestId('loading').textContent).toBe('true')
    expect(screen.getByTestId('error').textContent).toBe('')

    await act(async () => newRequest.resolve(roleResponse('owner')))
    await waitFor(() => expect(screen.getByTestId('role').textContent).toBe('owner'))
    expect(screen.getByTestId('error').textContent).toBe('')
  })

  it('preserves a verified role on token refresh', async () => {
    renderAuth()
    emit('SIGNED_IN', makeUser('user-1'))
    await waitFor(() => expect(screen.getByTestId('role').textContent).toBe('owner'))

    emit('TOKEN_REFRESHED', makeUser('user-1'))

    expect(screen.getByTestId('role').textContent).toBe('owner')
    expect(screen.getByTestId('loading').textContent).toBe('false')
    expect(mocks.lookupRole).toHaveBeenCalledOnce()
  })

  it('keeps loading until the original request settles when the same event is repeated', async () => {
    const pending = deferred()
    mocks.lookupRole.mockReturnValue(pending.promise)
    renderAuth()

    emit('INITIAL_SESSION', makeUser('user-1'))
    await waitFor(() => expect(mocks.lookupRole).toHaveBeenCalledOnce())
    emit('INITIAL_SESSION', makeUser('user-1'))

    expect(screen.getByTestId('loading').textContent).toBe('true')
    await act(async () => pending.resolve(roleResponse('attendant')))
    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'))
    expect(screen.getByTestId('role').textContent).toBe('attendant')
    expect(mocks.lookupRole).toHaveBeenCalledOnce()
  })

  it('unsubscribes and ignores pending role results after unmount', async () => {
    const pending = deferred()
    mocks.lookupRole.mockReturnValue(pending.promise)
    const { unmount } = renderAuth()

    emit('SIGNED_IN', makeUser('user-1'))
    await waitFor(() => expect(mocks.lookupRole).toHaveBeenCalledOnce())
    unmount()

    expect(mocks.subscription.unsubscribe).toHaveBeenCalledOnce()
    await act(async () => pending.resolve(roleResponse('owner')))
  })
})
