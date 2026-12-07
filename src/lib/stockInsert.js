export function getStockInsertErrorMessage(error) {
  if (error?.code === '42501' || error?.status === 403) {
    return 'Access denied. Please contact admin.'
  }

  return error?.message || 'Failed to add product'
}

export async function insertStockRecord(supabase, stockData, { onQueryComplete } = {}) {
  const stockToInsert = {
    product_name: stockData.product_name,
    category: stockData.category,
    quantity: stockData.quantity,
    selling_price: stockData.selling_price,
    reorder_level: stockData.reorder_level,
    is_active: stockData.is_active
  }

  const { data, error } = await supabase
    .from('stock')
    .insert([stockToInsert])
    .select('id, product_name, category, quantity, selling_price, reorder_level, is_active')
    .single()

  onQueryComplete?.()

  if (error) throw error
  if (!data?.id) throw new Error('Stock insert returned no record')

  return data
}
