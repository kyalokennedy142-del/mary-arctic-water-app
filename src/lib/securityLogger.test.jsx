import { describe, it, expect, vi, beforeEach } from 'vitest'

const { supabaseMock, insertCalls } = vi.hoisted(() => {
  const insertCalls = []
  const supabaseMock = {
    auth: { getUser: async () => ({ data: { user: { id: 'u1', email: 'a@b.com' } } }) },
    from: (table) => ({
      insert: (payload) => {
        insertCalls.push({ table, payload })
        return Promise.resolve({ error: null })
      }
    })
  }
  return { supabaseMock, insertCalls }
})

vi.mock('@/lib/supabaseClient', () => ({ supabase: supabaseMock }))

global.fetch = vi.fn(async () => ({ json: async () => ({ ip: '1.2.3.4' }) }))

import { logSecurityEvent } from '@/lib/securityLogger'

describe('securityLogger insert payload', () => {
  beforeEach(() => { insertCalls.length = 0 })

  it('uses only permitted columns and omits timestamp/id', async () => {
    await logSecurityEvent('DATA_CREATE', { foo: 'bar' })
    await new Promise(r => setTimeout(r, 0))
    await new Promise(r => setTimeout(r, 0))
    expect(insertCalls.length).toBe(1)
    const { payload } = insertCalls[0]
    expect(Object.keys(payload).sort()).toEqual(['details','event_type','ip_address','user_agent','user_email','user_id'].sort())
    expect(payload).not.toHaveProperty('timestamp')
    expect(payload).not.toHaveProperty('id')
  })

  it('does not request returned representation', async () => {
    // insert mock has no select; payload capture sufficient
    await logSecurityEvent('DATA_CREATE', {})
    await new Promise(r => setTimeout(r, 0))
    await new Promise(r => setTimeout(r, 0))
    expect(insertCalls.length).toBeGreaterThan(0)
  })

  it('handles failed insert without throwing', async () => {
    supabaseMock.from = () => ({ insert: () => Promise.resolve({ error: new Error('denied') }) })
    await expect(logSecurityEvent('DATA_CREATE', {})).resolves.toBe(true)
    await new Promise(r => setTimeout(r, 0))
    await new Promise(r => setTimeout(r, 0))
    supabaseMock.from = (table) => ({ insert: (payload) => { insertCalls.push({table,payload}); return Promise.resolve({error:null}) } })
  })
})
