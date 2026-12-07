export const getSaleIdempotencyKey = (
  keyRef,
  payloadFingerprint,
  createKey = () => globalThis.crypto.randomUUID()
) => {
  if (keyRef.current?.payloadFingerprint !== payloadFingerprint) {
    keyRef.current = {
      payloadFingerprint,
      key: createKey()
    }
  }

  return keyRef.current.key
}

export const recordSaleAtomic = async (supabase, saleData) => {
  const { data, error } = await supabase.rpc('record_sale_atomic', {
    p_idempotency_key: saleData.idempotency_key,
    p_customer_mode: saleData.customer_mode,
    p_customer_id: saleData.customer_id,
    p_stock_id: saleData.stock_id,
    p_quantity: saleData.quantity,
    p_unit_price: saleData.unit_price,
    p_sale_date: saleData.sale_date,
    p_notes: saleData.notes
  })

  if (error) throw error

  const sale = data?.result?.sale
  if (!sale?.id) throw new Error('Atomic sale RPC returned no sale record')

  return sale
}
