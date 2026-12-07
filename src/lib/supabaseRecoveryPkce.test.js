import { createClient } from '@supabase/supabase-js'
import { afterEach, describe, expect, it, vi } from 'vitest'

const storageKey = 'aqua-pkce-recovery-test'
const clients = []

function makeSession() {
  return {
    access_token: 'test-access-token',
    token_type: 'bearer',
    expires_in: 3600,
    refresh_token: 'test-refresh-token',
    user: {
      id: 'recovery-user',
      aud: 'authenticated',
      role: 'authenticated',
      email: 'recovery@example.test'
    }
  }
}

function makeResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  })
}

function createAuthClient(fetchMock, clientStorageKey = storageKey) {
  const client = createClient('http://127.0.0.1:54321', 'unit-test-key', {
    auth: {
      autoRefreshToken: false,
      persistSession: true,
      detectSessionInUrl: true,
      flowType: 'pkce',
      storage: window.localStorage,
      storageKey: clientStorageKey
    },
    global: { fetch: fetchMock }
  })
  clients.push(client)
  return client
}

function setCallbackUrl(url) {
  window.history.replaceState({}, '', url)
}

describe('Supabase PKCE recovery callback', () => {
  afterEach(async () => {
    await Promise.all(clients.map(client => client.auth.dispose()))
    clients.length = 0
    window.localStorage.clear()
    setCallbackUrl('/')
  })

  it('exchanges the query code once and preserves the HashRouter route', async () => {
    setCallbackUrl('/?code=recovery-code#/reset-password')
    window.localStorage.setItem(`${storageKey}-code-verifier`, JSON.stringify('test-verifier/recovery'))
    const fetchMock = vi.fn().mockResolvedValue(makeResponse(makeSession()))
    const supabase = createAuthClient(fetchMock)
    const events = []
    supabase.auth.onAuthStateChange((event) => events.push(event))

    await supabase.auth.initialize()
    const { data: { session } } = await supabase.auth.getSession()
    await supabase.auth.initialize()
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(session?.user.id).toBe('recovery-user')
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(new URL(fetchMock.mock.calls[0][0]).searchParams.get('grant_type')).toBe('pkce')
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      auth_code: 'recovery-code',
      code_verifier: 'test-verifier'
    })
    expect(events).toContain('PASSWORD_RECOVERY')
    expect(window.location.search).toBe('')
    expect(window.location.hash).toBe('#/reset-password')
  })

  it('does not establish a session when the recovery code is expired', async () => {
    setCallbackUrl('/?code=expired-code#/reset-password')
    window.localStorage.setItem(`${storageKey}-code-verifier`, JSON.stringify('test-verifier/recovery'))
    const fetchMock = vi.fn().mockResolvedValue(makeResponse({
      code: 'otp_expired',
      message: 'Recovery link expired'
    }, 400))
    const supabase = createAuthClient(fetchMock)

    await supabase.auth.initialize()
    const { data: { session } } = await supabase.auth.getSession()

    expect(fetchMock).toHaveBeenCalledOnce()
    expect(session).toBeNull()
  })

  it('keeps restored initial sessions and password login working without PKCE exchange', async () => {
    setCallbackUrl('/#/login')
    const storedSession = {
      ...makeSession(),
      expires_at: Math.floor(Date.now() / 1000) + 3600
    }
    window.localStorage.setItem(storageKey, JSON.stringify(storedSession))
    const fetchMock = vi.fn()
    const supabase = createAuthClient(fetchMock)
    const events = []
    supabase.auth.onAuthStateChange((event) => events.push(event))

    await supabase.auth.initialize()
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(events).toContain('INITIAL_SESSION')
    expect(fetchMock).not.toHaveBeenCalled()

    await supabase.auth.dispose()
    window.localStorage.removeItem(storageKey)
    const loginFetch = vi.fn().mockResolvedValue(makeResponse(makeSession()))
    const loginClient = createAuthClient(loginFetch, `${storageKey}-login`)
    const loginEvents = []
    loginClient.auth.onAuthStateChange((event) => loginEvents.push(event))
    await loginClient.auth.initialize()

    const { error } = await loginClient.auth.signInWithPassword({
      email: 'recovery@example.test',
      password: 'correct-password'
    })
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(error).toBeNull()
    expect(loginFetch).toHaveBeenCalledOnce()
    expect(new URL(loginFetch.mock.calls[0][0]).searchParams.get('grant_type')).toBe('password')
    expect(loginEvents).toContain('SIGNED_IN')
  })
})
