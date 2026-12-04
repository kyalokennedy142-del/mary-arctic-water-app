import { createElement } from 'react'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DataProvider } from '@/context/DataContext'
import ActiveStock from './Stock'
import LegacyStock from '../Stock'

const mocks = vi.hoisted(() => ({
  stockRows: [],
  insertCalls: [],
  readCount: 0,
  insertError: null,
  insertReject: null,
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  logSecurityEvent: vi.fn(),
  captureException: vi.fn(),
  debugRLS: vi.fn(),
  debugRLSError: vi.fn(),
  debugSupabase: vi.fn(),
  startTiming: vi.fn(),
  endTiming: vi.fn(),
  addTimingEvent: vi.fn()
}))

vi.mock('@/lib/supabaseClient', () => ({
  supabase: {
    from: (table) => ({
      select: () => ({
        order: async () => {
          mocks.readCount += 1
          return { data: [...mocks.stockRows], error: null }
        }
      }),
      insert: (rows) => {
        mocks.insertCalls.push({ table, rows })
        return {
          select: () => ({
            single: async () => {
              if (mocks.insertReject) throw mocks.insertReject
              if (mocks.insertError) return { data: null, error: mocks.insertError }

              const row = {
                id: 'stock-new',
                ...rows[0]
              }
              mocks.stockRows.push(row)
              return { data: row, error: null }
            }
          })
        }
      }
    })
  }
}))

vi.mock('@/lib/debug', () => ({
  debugRLS: mocks.debugRLS,
  debugRLSError: mocks.debugRLSError,
  debugSupabase: mocks.debugSupabase,
  startTiming: mocks.startTiming,
  endTiming: mocks.endTiming,
  addTimingEvent: mocks.addTimingEvent
}))

vi.mock('@/lib/securityLogger', () => ({
  logSecurityEvent: mocks.logSecurityEvent,
  SECURITY_EVENTS: {
    DATA_CREATE: 'DATA_CREATE',
    DATA_UPDATE: 'DATA_UPDATE',
    DATA_DELETE: 'DATA_DELETE'
  }
}))

vi.mock('@/sentry', () => ({
  Sentry: { captureException: mocks.captureException }
}))

vi.mock('sonner', () => ({
  toast: {
    error: mocks.toastError,
    success: mocks.toastSuccess
  }
}))

const stockPages = [
  ['active stock page', ActiveStock],
  ['legacy stock page', LegacyStock]
]

let scrollIntoViewDescriptor

async function openAndFillAddProductForm(Component) {
  const user = userEvent.setup()
  render(createElement(DataProvider, null, createElement(Component)))

  await waitFor(() => expect(mocks.readCount).toBe(1))
  await user.click(screen.getAllByRole('button', { name: 'Add Product' })[0])

  const productName = await screen.findByLabelText(/Product Name/)
  const form = productName.closest('form')
  const formQueries = within(form)

  await user.type(productName, 'Test product')
  formQueries.getByRole('combobox').focus()
  await user.keyboard('{ArrowDown}{Enter}')
  const [quantity, sellingPrice] = formQueries.getAllByRole('spinbutton')
  await user.type(quantity, '5')
  await user.type(sellingPrice, '20')

  return { form, formQueries, productName, quantity, sellingPrice, user }
}

describe.each(stockPages)('%s DataProvider Add Product integration', (_name, Component) => {
  beforeEach(() => {
    mocks.stockRows = []
    mocks.insertCalls = []
    mocks.readCount = 0
    mocks.insertError = null
    mocks.insertReject = null
    mocks.toastError.mockReset()
    mocks.toastSuccess.mockReset()
    mocks.logSecurityEvent.mockReset()
    mocks.captureException.mockReset()
    scrollIntoViewDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView')
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: vi.fn()
    })
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    if (scrollIntoViewDescriptor) {
      Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', scrollIntoViewDescriptor)
    } else {
      delete HTMLElement.prototype.scrollIntoView
    }
  })

  it('inserts the allowlisted fields, reports success, and refreshes the stock list', async () => {
    const { formQueries, user } = await openAndFillAddProductForm(Component)
    await user.click(formQueries.getByRole('button', { name: 'Add Product' }))

    await waitFor(() => expect(mocks.readCount).toBe(2))

    expect(mocks.insertCalls).toEqual([{
      table: 'stock',
      rows: [{
        product_name: 'Test product',
        category: 'water-bottles-filled',
        quantity: 5,
        selling_price: 20,
        cost_price: 0,
        reorder_level: 10,
        is_active: true
      }]
    }])
    expect(mocks.toastSuccess).toHaveBeenCalledTimes(1)
    expect(mocks.toastSuccess).toHaveBeenCalledWith('Product added!')
    expect(mocks.toastError).not.toHaveBeenCalled()
  })

  it('shows one error and preserves the form when Supabase returns an insert error', async () => {
    mocks.insertError = {
      code: 'PGRST204',
      message: "Could not find the 'description' column"
    }
    const { form, formQueries, productName, quantity, sellingPrice, user } =
      await openAndFillAddProductForm(Component)

    await user.click(formQueries.getByRole('button', { name: 'Add Product' }))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledTimes(1))

    expect(mocks.toastError).toHaveBeenCalledWith(mocks.insertError.message)
    expect(mocks.toastSuccess).not.toHaveBeenCalled()
    expect(productName.value).toBe('Test product')
    expect(quantity.value).toBe('5')
    expect(sellingPrice.value).toBe('20')
    expect(form.textContent).toContain('WATER BOTTLES FILLED')
  })

  it('shows one error and preserves the form when the insert request rejects', async () => {
    mocks.insertReject = new Error('Network unavailable')
    const { formQueries, productName, quantity, sellingPrice, user } =
      await openAndFillAddProductForm(Component)

    await user.click(formQueries.getByRole('button', { name: 'Add Product' }))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledTimes(1))

    expect(mocks.toastError).toHaveBeenCalledWith('Network unavailable')
    expect(mocks.toastSuccess).not.toHaveBeenCalled()
    expect(productName.value).toBe('Test product')
    expect(quantity.value).toBe('5')
    expect(sellingPrice.value).toBe('20')
  })

  it('shows the friendly access-denied message for an RLS insert error', async () => {
    mocks.insertError = {
      code: '42501',
      message: 'new row violates row-level security policy'
    }
    const { formQueries, user } = await openAndFillAddProductForm(Component)

    await user.click(formQueries.getByRole('button', { name: 'Add Product' }))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledTimes(1))

    expect(mocks.toastError).toHaveBeenCalledWith('Access denied. Please contact admin.')
    expect(mocks.toastSuccess).not.toHaveBeenCalled()
  })
})
