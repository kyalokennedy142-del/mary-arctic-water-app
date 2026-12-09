import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const { supabaseMock, state, rangeCalls } = vi.hoisted(() => {
  const state = { includeArchived: false, failOnPage: null, total: 1137 }
  const rangeCalls = []
  const supabaseMock = {
    from: () => {
      const builder = {
        _filtered: null,
        select: () => builder,
        order: () => builder,
        range: (start, end) => {
          rangeCalls.push([start, end])
          const pageSize = end - start + 1
          const all = Array.from({ length: state.total }, (_, i) => ({
            id: `c${i + 1}`,
            name: i < 26 ? `Customer ${i + 1}` : `Walk-in Customer ${String(i + 1).padStart(4, '0')}`,
            is_archived: false,
            created_at: new Date(Date.now() - i * 1000).toISOString()
          }))
          const archived = [{ id: 'a1', name: 'Archived Customer', is_archived: true, created_at: new Date().toISOString() }]
          const rows = state.includeArchived ? all.concat(archived) : all
          const filtered = builder._filtered ? rows.filter(r => r[builder._filtered.field] === builder._filtered.value) : rows
          if (state.failOnPage === Math.floor(start / 1000) + 1) {
            builder._result = { data: null, error: { code: '42501', status: 403, message: 'RLS' } }
          } else {
            builder._result = { data: filtered.slice(start, start + pageSize), error: null }
          }
          return builder
        },
        eq: (field, value) => {
          builder._filtered = { field, value }
          return builder
        },
        then: (resolve) => resolve(builder._result)
      }
      return builder
    }
  }
  return { supabaseMock, state, rangeCalls }
})

vi.mock('@/lib/supabaseClient', () => ({ supabase: supabaseMock }))

import { DataProvider, useData } from '@/context/DataContext'

describe('DataContext.getCustomers pagination', () => {
  beforeEach(() => {
    state.includeArchived = false
    state.failOnPage = null
    state.total = 1137
    rangeCalls.length = 0
  })

  it('retrieves all active customers across pages', async () => {
    const wrapper = ({ children }) => <DataProvider>{children}</DataProvider>
    const { result } = renderHook(() => useData(), { wrapper })
    let data
    await act(async () => { data = await result.current.getCustomers(false) })
    expect(rangeCalls[0]).toEqual([0, 999])
    expect(rangeCalls[1]).toEqual([1000, 1999])
    expect(rangeCalls.length).toBe(2)
    expect(data.length).toBe(1137)
    expect(data.filter(c => !/^walk-in customer/i.test(c.name)).length).toBe(26)
  })

  it('stops after a final page with fewer than 1,000 records', async () => {
    state.total = 1000
    const wrapper = ({ children }) => <DataProvider>{children}</DataProvider>
    const { result } = renderHook(() => useData(), { wrapper })
    let data
    await act(async () => { data = await result.current.getCustomers(false) })
    expect(data.length).toBe(1000)
    expect(rangeCalls.length).toBe(2)
  })

  it('does not loop forever when the final page is empty', async () => {
    state.total = 0
    const wrapper = ({ children }) => <DataProvider>{children}</DataProvider>
    const { result } = renderHook(() => useData(), { wrapper })
    let data
    await act(async () => { data = await result.current.getCustomers(false) })
    expect(data.length).toBe(0)
  })

  it('rejects when a later page fails', async () => {
    state.failOnPage = 2
    const wrapper = ({ children }) => <DataProvider>{children}</DataProvider>
    const { result } = renderHook(() => useData(), { wrapper })
    await expect(async () => {
      await act(async () => { await result.current.getCustomers(false) })
    }).rejects.toThrow()
  })

  it('retrieves archived customers when requested', async () => {
    state.includeArchived = true
    const wrapper = ({ children }) => <DataProvider>{children}</DataProvider>
    const { result } = renderHook(() => useData(), { wrapper })
    let data
    await act(async () => { data = await result.current.getCustomers(true) })
    expect(data.length).toBe(1138)
  })

  it('handles 999 records in one page', async () => {
    state.total = 999
    const wrapper = ({ children }) => <DataProvider>{children}</DataProvider>
    const { result } = renderHook(() => useData(), { wrapper })
    let data
    await act(async () => { data = await result.current.getCustomers(false) })
    expect(data.length).toBe(999)
    expect(rangeCalls.length).toBe(1)
  })

  it('handles 1001 records across two pages', async () => {
    state.total = 1001
    const wrapper = ({ children }) => <DataProvider>{children}</DataProvider>
    const { result } = renderHook(() => useData(), { wrapper })
    let data
    await act(async () => { data = await result.current.getCustomers(false) })
    expect(data.length).toBe(1001)
    expect(rangeCalls.length).toBe(2)
  })
})
