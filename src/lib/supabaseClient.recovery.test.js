import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(() => ({ auth: {} })),
  debugSupabase: vi.fn(),
  debugSupabaseError: vi.fn(),
  debugRLS: vi.fn(),
  startTiming: vi.fn(),
  endTiming: vi.fn(),
  addTimingEvent: vi.fn()
}))

vi.mock('@supabase/supabase-js', () => ({
  createClient: mocks.createClient
}))

vi.mock('@/lib/debug', () => ({
  debugSupabase: mocks.debugSupabase,
  debugSupabaseError: mocks.debugSupabaseError,
  debugRLS: mocks.debugRLS,
  startTiming: mocks.startTiming,
  endTiming: mocks.endTiming,
  addTimingEvent: mocks.addTimingEvent
}))

describe('configured Supabase recovery callback', () => {
  afterEach(() => {
    vi.resetModules()
    vi.unstubAllEnvs()
    mocks.createClient.mockClear()
  })

  it('enables automatic PKCE callback detection', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://unit-test.supabase.co')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'unit-test-key')

    await import('./supabaseClient.js')

    expect(mocks.createClient).toHaveBeenCalledWith(
      'https://unit-test.supabase.co',
      'unit-test-key',
      expect.objectContaining({
        auth: expect.objectContaining({
          detectSessionInUrl: true,
          flowType: 'pkce'
        })
      })
    )
  })
})
