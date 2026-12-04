import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getStockInsertErrorMessage, insertStockRecord } from './stockInsert.js'

const makeSupabase = (single) => {
  const calls = []
  const supabase = {
    from: (table) => ({
      insert: (rows) => {
        calls.push({ table, rows })
        return {
          select: () => ({ single })
        }
      }
    })
  }

  return { supabase, calls }
}

test('insertStockRecord inserts only the seven supported fields and returns the confirmed row', async () => {
  const row = { id: 'stock-1', product_name: 'Bottle' }
  const { supabase, calls } = makeSupabase(async () => ({ data: row, error: null }))

  assert.equal(await insertStockRecord(supabase, {
    product_name: 'Bottle',
    category: 'water-bottles-filled',
    quantity: 4,
    selling_price: 25,
    cost_price: 10,
    reorder_level: 3,
    is_active: true,
    description: 'unsupported',
    supplier: 'unsupported',
    extra_field: 'unsupported'
  }), row)
  assert.deepEqual(calls, [{
    table: 'stock',
    rows: [{
      product_name: 'Bottle',
      category: 'water-bottles-filled',
      quantity: 4,
      selling_price: 25,
      cost_price: 10,
      reorder_level: 3,
      is_active: true
    }]
  }])
})

test('insertStockRecord propagates a PGRST204 error', async () => {
  const error = { code: 'PGRST204', message: "Could not find the 'description' column" }
  const { supabase } = makeSupabase(async () => ({ data: null, error }))

  await assert.rejects(insertStockRecord(supabase, {}), (caught) => caught === error)
})

test('insertStockRecord propagates a rejected network request', async () => {
  const error = new Error('Network unavailable')
  const { supabase } = makeSupabase(() => Promise.reject(error))

  await assert.rejects(insertStockRecord(supabase, {}), (caught) => caught === error)
})

test('insertStockRecord signals when Supabase returned a query response', async () => {
  let queryCompleted = false
  const error = { code: 'PGRST204', message: 'Column not found' }
  const { supabase } = makeSupabase(async () => ({ data: null, error }))

  await assert.rejects(insertStockRecord(supabase, {}, {
    onQueryComplete: () => { queryCompleted = true }
  }), caught => caught === error)
  assert.equal(queryCompleted, true)
})

test('insertStockRecord does not signal query completion for a rejected request', async () => {
  let queryCompleted = false
  const error = new Error('Network unavailable')
  const { supabase } = makeSupabase(() => Promise.reject(error))

  await assert.rejects(insertStockRecord(supabase, {}, {
    onQueryComplete: () => { queryCompleted = true }
  }), caught => caught === error)
  assert.equal(queryCompleted, false)
})

test('insertStockRecord rejects a response without a returned row ID', async () => {
  const { supabase } = makeSupabase(async () => ({ data: { product_name: 'Bottle' }, error: null }))

  await assert.rejects(insertStockRecord(supabase, {}), /Stock insert returned no record/)
})

test('getStockInsertErrorMessage uses the friendly message for RLS errors', () => {
  assert.equal(getStockInsertErrorMessage({ code: '42501' }), 'Access denied. Please contact admin.')
  assert.equal(getStockInsertErrorMessage({ status: 403 }), 'Access denied. Please contact admin.')
})

test('getStockInsertErrorMessage preserves other messages and provides a fallback', () => {
  assert.equal(getStockInsertErrorMessage({ message: 'Column unavailable' }), 'Column unavailable')
  assert.equal(getStockInsertErrorMessage({}), 'Failed to add product')
})
