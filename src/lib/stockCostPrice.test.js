import { describe, it, expect, vi } from 'vitest'
import { validateCostPrice } from '@/lib/stockCostPrice'

describe('validateCostPrice', () => {
  it('rounds and accepts', () => {
    expect(validateCostPrice('100.126')).toEqual({ ok: true, value: 100.13 })
    expect(validateCostPrice('25.555')).toEqual({ ok: true, value: 25.56 })
    expect(validateCostPrice('0')).toEqual({ ok: true, value: 0 })
    expect(validateCostPrice('0.004')).toEqual({ ok: true, value: 0 })
  })
  it('boundary cases', () => {
    expect(validateCostPrice('9999999999.99')).toEqual({ ok: true, value: 9999999999.99 })
    expect(validateCostPrice('9999999999.991').ok).toBe(true)
    expect(validateCostPrice('9999999999.994').ok).toBe(true)
    expect(validateCostPrice('-0.001').ok).toBe(false)
    expect(validateCostPrice('1.005').value).toBe(1.01)
    expect(validateCostPrice('1.004').value).toBe(1.00)
    expect(validateCostPrice('100.126').value).toBe(100.13)
    expect(validateCostPrice(null).ok).toBe(false)
    expect(validateCostPrice(undefined).ok).toBe(false)
  })
  it('rejects negative/invalid/overflow', () => {
    expect(validateCostPrice('-0.001').ok).toBe(false)
    expect(validateCostPrice('-10').ok).toBe(false)
    expect(validateCostPrice('NaN').ok).toBe(false)
    expect(validateCostPrice('Infinity').ok).toBe(false)
    expect(validateCostPrice('9999999999.995').ok).toBe(false)
    expect(validateCostPrice('').ok).toBe(false)
  })
})
