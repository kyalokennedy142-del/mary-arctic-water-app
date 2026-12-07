import { supabase } from '@/lib/supabaseClient'

const MAX_COST_PRICE = 9999999999.99

export const validateCostPrice = (value) => {
  const trimmed = String(value ?? '').trim()
  if (trimmed === '') return { ok: false, error: 'Cost price is required' }
  // Use string-based decimal validation to avoid float precision issues
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) return { ok: false, error: 'Cost price must be a valid number' }
  if (trimmed.startsWith('-')) return { ok: false, error: 'Cost price must not be negative' }
  const negative = trimmed.startsWith('-')
  const abs = negative ? trimmed.slice(1) : trimmed
  const [intPart, fracPart = ''] = abs.split('.')
  const fracPadded = (fracPart + '000').slice(0, 3)
  const centsWhole = BigInt(intPart) * 100n + BigInt(fracPadded.slice(0, 2))
  const thirdDigit = Number(fracPadded[2] || '0')
  let totalCents = centsWhole
  if (thirdDigit >= 5) totalCents += 1n
  const numberValue = Number(totalCents) / 100
  if (!Number.isFinite(numberValue)) return { ok: false, error: 'Cost price must be a finite number' }
  if (numberValue < 0) return { ok: false, error: 'Cost price must not be negative' }
  if (totalCents < 0n) return { ok: false, error: 'Cost price must not be negative' }
  if (numberValue > MAX_COST_PRICE) return { ok: false, error: 'Cost price exceeds maximum' }
  const roundedValue = Number(totalCents) / 100
  return { ok: true, value: Number(roundedValue.toFixed(2)) }
}

export const isOwnerWithAal2 = async () => {
  try {
    const { data: sessionData } = await supabase.auth.getSession()
    if (!sessionData?.session?.user) return false
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('role')
      .eq('id', sessionData.session.user.id)
      .single()
    return profile?.role === 'owner'
  } catch {
    return false
  }
}

export const getStockCostPrices = async (stockIds) => {
  if (!Array.isArray(stockIds) || stockIds.length === 0) return []
  const unique = [...new Set(stockIds.filter(Boolean))]
  const batchSize = 100
  const results = []
  for (let i = 0; i < unique.length; i += batchSize) {
    const batch = unique.slice(i, i + batchSize)
    const { data, error } = await supabase.rpc('get_stock_cost_prices', { p_stock_ids: batch })
    if (error) throw error
    if (Array.isArray(data)) results.push(...data)
  }
  return results
}

export const setStockCostPrice = async (stockId, costPrice) => {
  const validation = validateCostPrice(costPrice)
  if (!validation.ok) throw new Error(validation.error)
  const { data, error } = await supabase.rpc('set_stock_cost_price', {
    p_stock_id: stockId,
    p_cost_price: validation.value
  })
  if (error) throw error
  const row = Array.isArray(data) ? data[0] : data
  if (!row?.stock_id) throw new Error('Cost price RPC returned no record')
  return row
}