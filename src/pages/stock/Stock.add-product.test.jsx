import { createElement } from 'react'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ActiveStock from './Stock'
import LegacyStock from '../Stock'

const mocks = vi.hoisted(() => ({
  context: {
    getStock: vi.fn(),
    createStock: vi.fn(),
    updateStock: vi.fn(),
    deleteStock: vi.fn(),
    archiveStock: vi.fn(),
    restoreStock: vi.fn()
  },
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  logSecurityEvent: vi.fn(),
  securityEvents: {
    DATA_CREATE: 'DATA_CREATE',
    DATA_UPDATE: 'DATA_UPDATE',
    DATA_DELETE: 'DATA_DELETE'
  }
}))

vi.mock('@/context/DataContext', () => ({
  useData: () => mocks.context
}))

vi.mock('sonner', () => ({
  toast: {
    error: mocks.toastError,
    success: mocks.toastSuccess
  }
}))

vi.mock('@/lib/securityLogger', () => ({
  logSecurityEvent: mocks.logSecurityEvent,
  SECURITY_EVENTS: mocks.securityEvents
}))

const stockPages = [
  ['active stock page', ActiveStock],
  ['legacy stock page', LegacyStock]
]

let scrollIntoViewDescriptor

async function openAndFillAddProductForm(Component) {
  const user = userEvent.setup()
  render(createElement(Component))

  await waitFor(() => expect(mocks.context.getStock).toHaveBeenCalledTimes(1))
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

describe.each(stockPages)('%s Add Product', (_name, Component) => {
  beforeEach(() => {
    mocks.context.getStock.mockResolvedValue([])
    mocks.context.createStock.mockRejectedValue(new Error('Insert failed'))
    scrollIntoViewDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView')
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: vi.fn()
    })
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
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

  it('shows one error, no success, and preserves form values after an insert failure', async () => {
    const { form, formQueries, productName, quantity, sellingPrice, user } = await openAndFillAddProductForm(Component)
    await user.click(formQueries.getByRole('button', { name: 'Add Product' }))

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledTimes(1))

    expect(mocks.toastError).toHaveBeenCalledWith('Insert failed')
    expect(mocks.toastSuccess).not.toHaveBeenCalled()
    expect(productName.value).toBe('Test product')
    expect(quantity.value).toBe('5')
    expect(sellingPrice.value).toBe('20')
    expect(form.textContent).toContain('WATER BOTTLES FILLED')
  })

  it('shows one success toast and refreshes the stock list after a successful insert', async () => {
    mocks.context.createStock.mockResolvedValue({ id: 'stock-1', product_name: 'Test product' })
    const { formQueries, user } = await openAndFillAddProductForm(Component)

    await user.click(formQueries.getByRole('button', { name: 'Add Product' }))

    await waitFor(() => expect(mocks.context.getStock).toHaveBeenCalledTimes(2))

    expect(mocks.toastSuccess).toHaveBeenCalledTimes(1)
    expect(mocks.toastSuccess).toHaveBeenCalledWith('Product added!')
    expect(mocks.toastError).not.toHaveBeenCalled()
  })

  it('shows the friendly access-denied message for an RLS insert failure', async () => {
    mocks.context.createStock.mockRejectedValue(Object.assign(new Error('Permission denied'), {
      code: '42501'
    }))
    const { formQueries, user } = await openAndFillAddProductForm(Component)

    await user.click(formQueries.getByRole('button', { name: 'Add Product' }))

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledTimes(1))

    expect(mocks.toastError).toHaveBeenCalledWith('Access denied. Please contact admin.')
    expect(mocks.toastSuccess).not.toHaveBeenCalled()
  })
})
