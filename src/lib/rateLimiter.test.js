import { describe, it, expect, vi, beforeEach } from 'vitest'

const insertCalls = []
const supabaseMock = {
  auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
  from: (table) => ({
    insert: (payload) => {
      insertCalls.push({ table, payload })
      return Promise.resolve({ error: null })
    }
  })
}

vi.mock('@/lib/supabaseClient', () => ({ supabase: supabaseMock }))

import { checkRateLimit } from '@/lib/rateLimiter'

describe('rateLimiter insert payload', () => {
  beforeEach(() => { insertCalls.length = 0 })

  it('uses only permitted columns and omits timestamp/id', async () => {
    for (let i = 0; i < 6; i++) await checkRateLimit('x@y.com')
    const call = insertCalls[insertCalls.length - 1]
    expect(Object.keys(call.payload).sort()).toEqual(['details','event_type','user_email','user_id'].sort())
    expect(call.payload).not.toHaveProperty('timestamp')
    expect(call.payload).not.toHaveProperty('id')
  })

  it('handles failed insert without disrupting flow', async () => {
    supabaseMock.from = () => ({ insert: () => { throw new Error('denied') } })
    await expect(checkRateLimit('z@y.com')).resolves.toBeDefined()
    supabaseMock.from = (table) => ({ insert: (payload) => { insertCalls.push({table,payload}); return Promise.resolve({error:null}) } })
  })
})
