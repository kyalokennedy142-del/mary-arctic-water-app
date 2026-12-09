/* eslint-disable no-unused-vars */
import { createContext, useContext, useState, useCallback } from 'react'
import { supabase } from '@/lib/supabaseClient'
import { debugRLS, debugRLSError, debugSupabase, startTiming, endTiming, addTimingEvent } from '@/lib/debug'
import { toast } from 'sonner'   
import { Sentry } from '@/sentry' // ✅ Sentry imported
import { recordSaleAtomic } from '@/lib/salesAtomic'
import { insertStockRecord } from '@/lib/stockInsert'

const DataContext = createContext(null)
const createStockUpdateError = (message) => Object.assign(new Error(message), { name: 'StockUpdateError' })
const notifyStockMutationError = (errorMessage) => (error, isUnexpected = false) => {
  if (!isUnexpected && (error.code === '42501' || error.status === 403)) {
    toast.error('Access denied. Please contact admin.')
    return
  }
  toast.error(`${isUnexpected ? 'Unexpected error' : errorMessage}: ${error.message}`)
}

export const useData = () => {
  const context = useContext(DataContext)
  if (!context) throw new Error('useData must be used within DataProvider')
  return context
}

export function DataProvider({ children }) {
  const [globalLoading, setGlobalLoading] = useState(false)
  const [globalError, setGlobalError] = useState(null)

  // ✅ UPDATED SAFE FETCH WITH SENTRY TRACKING
  const safeFetch = useCallback(async (query, errorMessage = 'Operation failed', {
    propagateErrors = false,
    notifyError
  } = {}) => {
    const queryKey = `safeFetch-${Math.random().toString(36).substring(7)}`
    startTiming(queryKey)
    addTimingEvent(queryKey, 'safeFetch-start')
    let result
    try {
      result = await query
    } catch (err) {
      Sentry.captureException(err, { extra: { errorMessage } });
      debugSupabase(`❌ Unexpected error on ${errorMessage}:`, err)
      if (notifyError) notifyError(err, true)
      else toast.error('Unexpected error: ' + err.message)
      endTiming(queryKey)
      if (propagateErrors) throw err
      return { data: [], error: err }
    }

    addTimingEvent(queryKey, 'query-complete')
    const { data, error } = result
    if (error) {
      const isAccessError = error.code === '42501' || error.status === 403
      if (isAccessError) {
        debugRLSError(error, errorMessage)
        debugRLS(`🔐 RLS violation on: ${errorMessage}`, { code: error.code, status: error.status })
        Sentry.captureException(new Error(`RLS Violation: ${errorMessage}`), {
          extra: { errorCode: error.code, status: error.status }
        })
        if (notifyError) notifyError(error)
        else toast.error('Access denied. Please contact admin.')
      } else {
        Sentry.captureException(error, { extra: { errorMessage } })
        debugSupabase(`❌ Query error on ${errorMessage}:`, error)
        if (notifyError) notifyError(error)
        else toast.error(errorMessage + ': ' + error.message)
      }
      endTiming(queryKey)
      if (propagateErrors) throw error
      return { data: [], error: isAccessError ? null : error }
    }
    debugSupabase(`✅ ${errorMessage} - success`)
    endTiming(queryKey)
    return { data: data || [], error: null }
  }, [])

  const sanitizeForDatabase = useCallback((data) => {
    const sanitized = {}
    for (const [key, value] of Object.entries(data)) {
      if (key.endsWith('_id') || key === 'id' || 
          typeof value === 'number' || 
          typeof value === 'boolean' ||
          value instanceof Date) {
        sanitized[key] = value
      } else if (typeof value === 'string') {
        sanitized[key] = value
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#x27;')
          .trim()
      } else {
        sanitized[key] = value
      }
    }
    return sanitized
  }, [])

  // ============================================
  // CUSTOMERS
  // ============================================

  const getCustomers = useCallback(async (includeArchived = false) => {
    const pageSize = 1000
    const allCustomers = []
    let offset = 0

    while (true) {
      let query = supabase
        .from('customers')
        .select('id, name, phone, location, is_archived, created_at')
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(offset, offset + pageSize - 1)

      if (!includeArchived) query = query.eq('is_archived', false)

      const { data } = await safeFetch(query, 'Failed to load customers', { propagateErrors: true })
      if (!data || data.length === 0) break

      allCustomers.push(...data)
      if (data.length < pageSize) break
      offset += pageSize
    }

    return allCustomers
  }, [safeFetch])

  const createCustomer = useCallback(async (customerData) => {
    const sanitized = sanitizeForDatabase(customerData)
    const { data, error } = await safeFetch(
      supabase.from('customers').insert([sanitized]).select().single(),
      'Failed to add customer'
    )
    if (!error) toast.success('Customer added!')
    return data
  }, [safeFetch])

  const updateCustomer = useCallback(async (id, customerData) => {
    if (!id) throw new Error('Invalid customer ID')
    const sanitized = sanitizeForDatabase(customerData)
    const { data, error } = await safeFetch(
      supabase.from('customers').update({ ...sanitized, updated_at: new Date().toISOString() }).eq('id', id).select().single(),
      'Failed to update customer'
    )
    if (!error) toast.success('Customer updated!')
    return data
  }, [safeFetch])

  const archiveCustomer = useCallback(async (id, reason = 'User requested') => {
    if (!id) throw new Error('Invalid customer ID')
    const { data, error } = await safeFetch(
      supabase.from('customers').update({ is_archived: true, archived_at: new Date().toISOString(), archived_reason: reason }).eq('id', id).select().single(),
      'Failed to archive customer'
    )
    if (!error) toast.success('Customer archived!')
    return data
  }, [safeFetch])

  const restoreCustomer = useCallback(async (id) => {
    if (!id) throw new Error('Invalid customer ID')
    const { data, error } = await safeFetch(
      supabase.from('customers').update({ is_archived: false, archived_at: null, archived_reason: null }).eq('id', id).select().single(),
      'Failed to restore customer'
    )
    if (!error) toast.success('Customer restored!')
    return data
  }, [safeFetch])

  const deleteCustomer = useCallback(async (id) => {
    if (!id) throw new Error('Invalid customer ID')
    await supabase.from('sales').delete().eq('customer_id', id)
    const { error } = await safeFetch(
      supabase.from('customers').delete().eq('id', id),
      'Failed to delete customer'
    )
    if (!error) toast.success('Customer deleted!')
    return !error
  }, [safeFetch])

  // ============================================
  // STOCK
  // ============================================

  const getStock = useCallback(async () => {
    const { data } = await safeFetch(
      supabase.from('stock').select('id, product_name, category, quantity, selling_price, reorder_level, is_active').order('product_name'),
      'Failed to load stock'
    )
    return data
  }, [safeFetch])

  const createStock = useCallback(async (stockData) => {
    const errorMessage = 'Failed to add stock'
    const queryKey = `safeFetch-${Math.random().toString(36).substring(7)}`
    startTiming(queryKey)
    addTimingEvent(queryKey, 'safeFetch-start')

    try {
      const sanitizedStockData = sanitizeForDatabase(stockData)
      const stockToInsert = {
        product_name: sanitizedStockData.product_name,
        category: sanitizedStockData.category,
        quantity: stockData.quantity,
        selling_price: stockData.selling_price,
        reorder_level: stockData.reorder_level,
        is_active: stockData.is_active !== false
      }
      const data = await insertStockRecord(supabase, stockToInsert, {
        onQueryComplete: () => addTimingEvent(queryKey, 'query-complete')
      })
      debugSupabase(`✅ ${errorMessage} - success`)
      return data
    } catch (error) {
      const isAccessError = error?.code === '42501' || error?.status === 403
      if (isAccessError) {
        debugRLSError(error, errorMessage)
        debugRLS(`🔐 RLS violation on: ${errorMessage}`, { code: error.code, status: error.status })
      } else {
        const errorType = error?.code || error?.status ? 'Query error' : 'Unexpected error'
        debugSupabase(`❌ ${errorType} on ${errorMessage}:`, error)
      }
      throw error
    } finally {
      endTiming(queryKey)
    }
  }, [sanitizeForDatabase])

  const updateStock = useCallback(async (id, stockData) => {
    if (!id) throw new Error('Invalid stock ID')
    const stockToUpdate = Object.entries({
      product_name: stockData.product_name,
      category: stockData.category,
      quantity: stockData.quantity !== undefined ? parseInt(stockData.quantity) : undefined,
      selling_price: stockData.selling_price !== undefined ? parseFloat(stockData.selling_price) : undefined,
      reorder_level: stockData.reorder_level !== undefined ? parseInt(stockData.reorder_level) : undefined,
      is_active: stockData.is_active,
      updated_at: new Date().toISOString()
    }).reduce((acc, [key, value]) => { if (value !== undefined) acc[key] = value; return acc }, {})
    
    const { data, error } = await safeFetch(
      supabase.from('stock').update(stockToUpdate).eq('id', id).select('id, product_name, category, quantity, selling_price, reorder_level, is_active').single(),
      'Failed to update stock'
    )
    if (error) throw error
    if (!data?.id) throw new Error('Stock update affected no record')
    toast.success('Stock updated!')
    return data
  }, [safeFetch])

  // Permanently deleting stock is disabled until production FK and RLS rules are verified.
  const deleteStock = useCallback(async (itemId) => {
    if (!itemId) throw new Error('Invalid stock ID')
    throw new Error('Permanent stock deletion is disabled until production foreign-key and RLS rules are verified')
  }, [])

  const archiveStock = useCallback(async (itemId) => {
    if (!itemId) throw new Error('Invalid stock ID')
    let data
    let queryError
    try {
      const result = await supabase.from('stock')
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq('id', itemId).eq('is_active', true).select('id, is_active').maybeSingle()
      data = result.data
      queryError = result.error
    } catch (error) {
      notifyStockMutationError('Failed to archive stock')(error, true)
      throw error
    }
    if (queryError) {
      notifyStockMutationError('Failed to archive stock')(queryError)
      throw queryError
    }
    if (!data?.id) {
      throw createStockUpdateError('No matching active stock row was updated. It may have changed state or may not be accessible; refresh and try again.')
    }
    if (data.is_active !== false) throw createStockUpdateError('Archive update returned an unexpected stock status.')
    return data
  }, [])

  const restoreStock = useCallback(async (itemId) => {
    if (!itemId) throw new Error('Invalid stock ID')
    let data
    let queryError
    try {
      const result = await supabase.from('stock')
        .update({ is_active: true, updated_at: new Date().toISOString() })
        .eq('id', itemId).eq('is_active', false).select('id, is_active').maybeSingle()
      data = result.data
      queryError = result.error
    } catch (error) {
      notifyStockMutationError('Failed to restore stock')(error, true)
      throw error
    }
    if (queryError) {
      notifyStockMutationError('Failed to restore stock')(queryError)
      throw queryError
    }
    if (!data?.id) {
      throw createStockUpdateError('No matching archived stock row was updated. It may have changed state or may not be accessible; refresh and try again.')
    }
    if (data.is_active !== true) throw createStockUpdateError('Restore update returned an unexpected stock status.')
    return data
  }, [])

  const reduceStock = useCallback(async (id, quantitySold) => {
    const { data: current } = await safeFetch(
      supabase.from('stock').select('quantity').eq('id', id).single(),
      'Failed to check stock'
    )
    if (!current || current.quantity < quantitySold) {
      toast.error('Insufficient stock')
      throw new Error('Not enough stock')
    }
    const { data, error } = await safeFetch(
      supabase.from('stock').update({ quantity: current.quantity - quantitySold, updated_at: new Date().toISOString() }).eq('id', id).select('id, product_name, category, quantity, selling_price, reorder_level, is_active').single(),
      'Failed to reduce stock'
    )
    if (error) throw error
    if (!data?.id) throw new Error('Stock reduction affected no record')
    return data
  }, [safeFetch])

  // ============================================
  // SALES
  // ============================================

  const getSales = useCallback(async (includeArchived = false) => {
    let query = supabase
      .from('sales')
      .select('id, customer_id, customer_name, product_id, product_name, quantity_sold, price, total, date, is_archived, notes, recorded_by')
      .order('date', { ascending: false })
      // 🔒 FIX: Removed .limit(100) so ALL sales are fetched, including August
    
    if (!includeArchived) query = query.eq('is_archived', false)
    
    const { data } = await safeFetch(query, 'Failed to load sales')
    return data
  }, [safeFetch])

  const createSale = useCallback(async (saleData) => {
    try {
      return await recordSaleAtomic(supabase, saleData)
    } catch (error) {
      Sentry.captureException(error, { extra: { operation: 'record_sale_atomic' } })
      debugSupabase('Failed to record sale atomically:', error)
      throw error
    }
  }, [])

  const updateSale = useCallback(async (id, saleData) => {
    if (!id) throw new Error('Invalid sale ID')
    const { data, error } = await safeFetch(
      supabase.from('sales').update({
        ...saleData,
        customer_name: saleData.customer_name, 
        product_name: saleData.product_name,
        quantity_sold: saleData.quantity_sold !== undefined ? parseInt(saleData.quantity_sold) : undefined,
        price: saleData.price !== undefined ? parseFloat(saleData.price) : undefined,
        total: saleData.total !== undefined ? parseFloat(saleData.total) : undefined,
        updated_at: new Date().toISOString()
      }).eq('id', id).select().single(),
      'Failed to update sale'
    )
    if (!error) toast.success('Sale updated!')
    return data
  }, [safeFetch])

  const archiveSale = useCallback(async (id, reason = 'User requested') => {
    if (!id) throw new Error('Invalid sale ID')
    const { data, error } = await safeFetch(
      supabase.from('sales').update({ is_archived: true, archived_at: new Date().toISOString(), archived_reason: reason, updated_at: new Date().toISOString() }).eq('id', id).select().single(),
      'Failed to archive sale'
    )
    if (!error) toast.success('Sale archived!')
    return data
  }, [safeFetch])

  const restoreSale = useCallback(async (id) => {
    if (!id) throw new Error('Invalid sale ID')
    const { data, error } = await safeFetch(
      supabase.from('sales').update({ is_archived: false, archived_at: null, archived_reason: null, updated_at: new Date().toISOString() }).eq('id', id).select().single(),
      'Failed to restore sale'
    )
    if (!error) toast.success('Sale restored!')
    return data
  }, [safeFetch])

  const deleteSale = useCallback(async (id) => {
    if (!id) throw new Error('Invalid sale ID')
    const { error } = await safeFetch(
      supabase.from('sales').delete().eq('id', id),
      'Failed to delete sale'
    )
    if (!error) toast.success('Sale deleted!')
    return !error
  }, [safeFetch])

  // ============================================
  // 🔔 REAL-TIME SALES SUBSCRIPTION
  // ============================================
  const subscribeToSales = useCallback((onChange) => {
    const channel = supabase
      .channel('realtime-sales')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sales' },
        (payload) => {
          debugSupabase('🔔 Real-time sales event:', payload.eventType)
          onChange(payload)
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [])

  // ============================================
  // PARALLEL DATA LOADING
  // ============================================
  
  const loadAllData = useCallback(async () => {
    setGlobalLoading(true)
    startTiming('loadAllData')
    addTimingEvent('loadAllData', 'parallel-fetch-start')
    
    try {
      const [customersData, stockData, salesData] = await Promise.all([
        getCustomers(),
        getStock(),
        getSales()
      ])
      
      addTimingEvent('loadAllData', 'parallel-fetch-complete')
      endTiming('loadAllData')
      setGlobalLoading(false)
      
      return { customers: customersData, stock: stockData, sales: salesData }
    } catch (error) {
      
      debugSupabase(`❌ Error loading all data:`, error)
      setGlobalError(error.message)
      setGlobalLoading(false)
      endTiming('loadAllData')
      return { customers: [], stock: [], sales: [] }
    }
  }, [getCustomers, getStock, getSales])

  const value = {
    loading: globalLoading,
    error: globalError,
    getCustomers, createCustomer, updateCustomer, archiveCustomer, restoreCustomer, deleteCustomer,
    getStock, createStock, updateStock, deleteStock, archiveStock, restoreStock, reduceStock,
    getSales, createSale, updateSale, archiveSale, restoreSale, deleteSale,
    loadAllData,
    subscribeToSales 
  }

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}
