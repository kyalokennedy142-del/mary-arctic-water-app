import { describe, it, expect } from 'vitest'
import { getSaleIdempotencyKey, recordSaleAtomic } from './salesAtomic.js'

describe('salesAtomic', () => {
  it('recordSaleAtomic calls the RPC with the approved named arguments', async () => {
    const sale = { id: 'sale-1', customer_name: 'Walk-in Customer' }
    const calls = []
    const supabase = {
      rpc: async (...args) => {
        calls.push(args)
        return { data: { result: { sale }, replayed: false }, error: null }
      }
    }
    const saleData = {
      idempotency_key: 'key-1',
      customer_mode: 'walk_in',
      customer_id: null,
      stock_id: 'stock-1',
      quantity: 2,
      unit_price: 10.25,
      sale_date: '2025-01-02T12:00:00.000Z',
      notes: 'counter sale'
    }

    expect(await recordSaleAtomic(supabase, saleData)).toEqual(sale)
    expect(calls).toEqual([[
      'record_sale_atomic',
      {
        p_idempotency_key: 'key-1',
        p_customer_mode: 'walk_in',
        p_customer_id: null,
        p_stock_id: 'stock-1',
        p_quantity: 2,
        p_unit_price: 10.25,
        p_sale_date: '2025-01-02T12:00:00.000Z',
        p_notes: 'counter sale'
      }
    ]])
  })

  it('recordSaleAtomic propagates RPC errors and rejects incomplete success responses', async () => {
    const rpcError = new Error('RPC failed')
    const failingClient = { rpc: async () => ({ data: null, error: rpcError }) }
    const invalidClient = { rpc: async () => ({ data: { result: {} }, error: null }) }

    await expect(recordSaleAtomic(failingClient, {})).rejects.toBe(rpcError)
    await expect(recordSaleAtomic(invalidClient, {})).rejects.toThrow(/returned no sale record/)
  })

  it('walk-in sale uses NULL customer relationship and does not create a customer', async () => {
    const sale = { id: 'sale-walkin', customer_id: null, customer_name: 'Walk-in Customer' }
    const calls = []
    const supabase = {
      rpc: async (...args) => {
        calls.push(args)
        return { data: { result: { sale }, replayed: false }, error: null }
      }
    }
    const saleData = {
      idempotency_key: 'walkin-key',
      customer_mode: 'walk_in',
      customer_id: null,
      stock_id: 'stock-1',
      quantity: 1,
      unit_price: 50,
      sale_date: '2025-01-02T12:00:00.000Z',
      notes: null
    }

    expect(await recordSaleAtomic(supabase, saleData)).toEqual(sale)
    expect(calls[0][1].p_customer_id).toBeNull()
    expect(calls[0][1].p_customer_mode).toBe('walk_in')
  })

  it('multiple walk-in sales create separate records without customer insertion', async () => {
    const sales = []
    const supabase = {
      rpc: async (_name, payload) => {
        const sale = { id: `sale-${sales.length + 1}`, customer_id: null, customer_name: 'Walk-in Customer' }
        sales.push(sale)
        return { data: { result: { sale }, replayed: false }, error: null }
      }
    }
    const first = await recordSaleAtomic(supabase, { idempotency_key: 'k1', customer_mode: 'walk_in', customer_id: null, stock_id: 's1', quantity: 1, unit_price: 10, sale_date: '2025-01-01T00:00:00.000Z', notes: null })
    const second = await recordSaleAtomic(supabase, { idempotency_key: 'k2', customer_mode: 'walk_in', customer_id: null, stock_id: 's1', quantity: 2, unit_price: 10, sale_date: '2025-01-01T00:00:00.000Z', notes: null })
    expect(first.id).not.toBe(second.id)
    expect(first.customer_id).toBeNull()
    expect(second.customer_id).toBeNull()
  })

  it('idempotency keys are reused for the same payload and rotated when it changes', () => {
    const keyRef = { current: null }
    let nextKey = 0
    const createKey = () => `key-${++nextKey}`

    expect(getSaleIdempotencyKey(keyRef, 'payload-a', createKey)).toBe('key-1')
    expect(getSaleIdempotencyKey(keyRef, 'payload-a', createKey)).toBe('key-1')
    expect(getSaleIdempotencyKey(keyRef, 'payload-b', createKey)).toBe('key-2')
    expect(getSaleIdempotencyKey(keyRef, 'payload-b', createKey)).toBe('key-2')
  })
})



