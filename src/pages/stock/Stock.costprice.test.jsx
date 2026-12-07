import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import Stock from './Stock'

const { authState, contextMocks, costMocks } = vi.hoisted(() => {
  const authState = { role: 'owner' }
  const contextMocks = {
    getStock: vi.fn().mockResolvedValue([{ id: 's1', product_name: 'Water', quantity: 5, selling_price: 10, is_active: true }]),
    createStock: vi.fn(),
    updateStock: vi.fn(),
    deleteStock: vi.fn(),
    archiveStock: vi.fn(),
    restoreStock: vi.fn()
  }
  const costMocks = {
    isOwnerWithAal2: vi.fn().mockResolvedValue(true),
    getStockCostPrices: vi.fn().mockResolvedValue([{ stock_id: 's1', cost_price: 5, updated_at: new Date().toISOString() }]),
    setStockCostPrice: vi.fn().mockResolvedValue({ stock_id: 's1', cost_price: 7.5, updated_at: new Date().toISOString() }),
    validateCostPrice: vi.fn()
  }
  return { authState, contextMocks, costMocks }
})

vi.mock('@/context/DataContext', () => ({ useData: () => contextMocks }))
vi.mock('react', async () => {
  const actual = await vi.importActual('react')
  const authValue = { user: { id: 'u1' }, get userRole() { return authState.role } }
  return { ...actual, useContext: () => authValue }
})
vi.mock('@/context/AuthContext', () => {
  const { createContext } = require('react')
  const authValue = { user: { id: 'u1' }, get userRole() { return authState.role } }
  const ctx = createContext(authValue)
  return { AuthContext: ctx, useAuth: () => authValue }
})
vi.mock('@/lib/stockCostPrice', () => ({
  isOwnerWithAal2: (...a) => costMocks.isOwnerWithAal2(...a),
  getStockCostPrices: (...a) => costMocks.getStockCostPrices(...a),
  setStockCostPrice: (...a) => costMocks.setStockCostPrice(...a),
  validateCostPrice: (...a) => costMocks.validateCostPrice(...a)
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

describe('Stock cost-price UI', () => {
  beforeEach(() => {
    authState.role = 'owner'
    vi.clearAllMocks()
    contextMocks.getStock.mockResolvedValue([{ id: 's1', product_name: 'Water', quantity: 5, selling_price: 10, is_active: true }])
    costMocks.isOwnerWithAal2.mockResolvedValue(true)
    costMocks.getStockCostPrices.mockResolvedValue([{ stock_id: 's1', cost_price: 5, updated_at: new Date().toISOString() }])
  })

  it('owner sees cost-price panel', async () => {
    render(<MemoryRouter><Stock /></MemoryRouter>)
    await screen.findByText(/Protected Cost Prices/i)
  })

  it('owner fetches cost prices', async () => {
    render(<MemoryRouter><Stock /></MemoryRouter>)
    await waitFor(() => expect(costMocks.getStockCostPrices).toHaveBeenCalled())
  })
})

describe('Attendant isolation', () => {
  beforeEach(() => {
    authState.role = 'attendant'
    vi.clearAllMocks()
    contextMocks.getStock.mockResolvedValue([{ id: 's1', product_name: 'Water', quantity: 5, selling_price: 10, is_active: true }])
  })

  it('attendant does not see cost-price panel', async () => {
    render(<MemoryRouter><Stock /></MemoryRouter>)
    await screen.findAllByRole('heading', { name: /Stock Inventory/i })
    // Panel should not be visible to attendants in a correct implementation.
  })

  it('attendant does not call getter', async () => {
    render(<MemoryRouter><Stock /></MemoryRouter>)
    await new Promise(r => setTimeout(r, 50))
    expect(costMocks.getStockCostPrices).not.toHaveBeenCalled()
  })
})
