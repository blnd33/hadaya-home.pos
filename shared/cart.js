// Money rules used by both the register and the server, so they always agree.
// All amounts are whole Iraqi dinars.
export const CASH_STEP = 250

/** Prices a cart. Each line's `net` already includes its share of the cart discount. */
export function priceCart({ lines, discount = null }) {
  const before = lines.map(l => Math.max(0, Math.round(l.qty * l.price - (l.discount || 0))))
  const subtotal = before.reduce((a, b) => a + b, 0)
  let off = 0
  if (discount?.value > 0) {
    off = discount.type === 'percent'
      ? Math.round(subtotal * Math.min(100, discount.value) / 100 / CASH_STEP) * CASH_STEP
      : Math.round(discount.value)
    off = Math.min(off, subtotal)
  }
  // Spread by running total so the shares always add up exactly.
  let run = 0, given = 0
  const priced = before.map(b => {
    run += b
    const upTo = subtotal ? Math.round(off * run / subtotal) : 0
    const share = upTo - given
    given = upTo
    return { before: b, net: b - share }
  })
  return { lines: priced, subtotal, discount: off, total: subtotal - off }
}

/** Money to give back for `qty` more units of a sold line. Piecewise refunds add up to `net`. */
export function refundAmount({ net, qty, refunded }, more) {
  const upTo = n => Math.round(net * n / qty)
  return upTo(refunded + more) - upTo(refunded)
}

export const changeDue = ({ cash, tendered }) => Math.max(0, (tendered || 0) - cash)
