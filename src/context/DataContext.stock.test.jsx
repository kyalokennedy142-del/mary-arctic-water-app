import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const { supabaseMock, queryCalls } = vi.hoisted(() => {
  const queryCalls = []
  const supabaseMock = {
    from: (table) => {
      const builder = {
        select: (projection) => {
          queryCalls.push({ table, projection })
          return {
            order: async () => ({ data: [{ id: 's1', product_name: 'Water', quantity: 5 }], error: null })
          }
        }
      }
      return builder
    }
  }
  return { supabaseMock, queryCalls }
})

vi.mock('@/lib/supabaseClient', () => ({ supabase: supabaseMock }))

import { DataProvider, useData } from '@/context/DataContext'

describe('DataContext.getStock query shape', () => {
  beforeEach(() => { queryCalls.length = 0 })

  it('uses exact permitted projection without cost_price or select(*)', async () => {
    const wrapper = ({ children }) => <DataProvider>{children}</DataProvider>
    const { result } = renderHook(() => useData(), { wrapper })
    let data
    await act(async () => { data = await result.current.getStock() })
    expect(queryCalls[0].table).toBe('stock')
    expect(queryCalls[0].projection).toBe('id, product_name, category, quantity, selling_price, reorder_level, is_active')
    expect(queryCalls[0].projection).not.toContain('cost_price')
    expect(queryCalls[0].projection).not.toBe('*')
    expect(data).toEqual([{ id: 's1', product_name: 'Water', quantity: 5 }])
  })
})
