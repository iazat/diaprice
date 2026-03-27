export type CalcItem = { price: number; qty: number }

/**
 * Calculates estimate totals with discount and optional VAT.
 */
export function calcEstimate(items: CalcItem[], discount: number, vatEnabled: boolean) {
  const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0)
  const discountAmt = Math.round((subtotal * discount) / 100)
  const afterDiscount = subtotal - discountAmt
  const vatAmt = vatEnabled ? Math.round(afterDiscount * 0.05) : 0
  const total = afterDiscount + vatAmt
  return { subtotal, discountAmt, afterDiscount, vatAmt, total }
}
