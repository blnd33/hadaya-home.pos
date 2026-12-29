import { priceCart, refundAmount } from '../shared/cart.js'
import { Refuse, int, text, uuid, oneOf } from './check.js'
import { lockProducts, moveStock } from './stock.js'
import { makeCan } from '../shared/permissions.js'

export const openShift = (t, userId) => t.one('SELECT * FROM shifts WHERE user_id = ? AND closed_at IS NULL', [userId])

/** What each customer owes: debt sales, minus payments, minus returns taken off the debt. */
export const BALANCE_SQL = `(COALESCE((SELECT SUM(credit) FROM sales WHERE customer_id = c.id), 0)
  - COALESCE((SELECT SUM(amount) FROM customer_payments WHERE customer_id = c.id), 0)
  - COALESCE((SELECT SUM(r.total) FROM refunds r JOIN sales s ON s.id = r.sale_id WHERE s.customer_id = c.id AND r.method = 'credit'), 0))`

const brief = s => ({ id: s.id, uuid: s.uuid, total: s.total, flagged: s.flagged })

/**
 * Records a sale. Safe to send again with the same uuid: the first one wins.
 * Stock may go below zero, because the item has already left the shop.
 */
export async function createSale(db, user, b) {
  // A sale kept on a shared device waits for the person who made it.
  if (b.user_id && Number(b.user_id) !== user.id) throw new Refuse('other_person', 401)
  const id = uuid(b.uuid)
  const again = () => db.one('SELECT * FROM sales WHERE uuid = ?', [id])
  const old = await again()
  if (old) return brief(old)
  if (!Array.isArray(b.lines) || !b.lines.length || b.lines.length > 300) throw new Refuse('empty_cart')
  const lines = b.lines.map(l => ({ product_id: int(l.product_id, 'product'), qty: int(l.qty, 'qty', { min: 1, max: 1e5 }), price: int(l.price, 'price'), discount: int(l.discount ?? 0, 'discount') }))
  const discount = b.discount ? { type: oneOf(b.discount.type, ['amount', 'percent'], 'discount'), value: Number(b.discount.value) || 0 } : null
  const cart = priceCart({ lines, discount })
  if (cart.total > 2e9) throw new Refuse('bad_total')
  const pay = Object.fromEntries(['cash', 'card', 'credit'].map(k => [k, int(b.payments?.[k] ?? 0, 'payment')]))
  if (pay.cash + pay.card + pay.credit !== cart.total) throw new Refuse('payment_mismatch')
  if (pay.credit && !b.customer_id) throw new Refuse('customer_required')
  const can = makeCan(user)
  if (pay.credit && !can('sell.debt')) throw new Refuse('not_allowed', 403)
  const at = new Date(b.created_at || Date.now()), age = Date.now() - at
  const created_at = age > -300e3 && age < 30 * 86400e3 ? at : new Date()
  // A price lower than allowed is marked for review, never refused: offline sales have already left the shop.
  const limit = can('sell.discount', 'sell.price') ? user.max_discount : 0
  try {
    return await db.tx(async t => {
      const products = await lockProducts(t, lines.map(l => l.product_id))
      if (b.customer_id && !(await t.one('SELECT id FROM customers WHERE id = ?', [b.customer_id]))) throw new Refuse('customer_required')
      // An offline sale keeps the drawer it was made with, if that drawer is this person's.
      const shift = (b.shift_id && await t.one('SELECT id FROM shifts WHERE id = ? AND user_id = ?', [b.shift_id, user.id])) || await openShift(t, user.id)
      const list = lines.reduce((s, l) => s + l.qty * products.get(l.product_id).price, 0)
      const row = { uuid: id, user_id: user.id, shift_id: shift?.id ?? null, customer_id: b.customer_id || null, subtotal: cart.subtotal, discount: cart.discount, total: cart.total, ...pay, tendered: int(b.tendered ?? pay.cash, 'payment'), flagged: user.role !== 'admin' && cart.total < list * (1 - limit / 100) ? 1 : 0, note: text(b.note, 'note', { max: 300 }), created_at }
      const saleId = await t.insert('sales', row)
      for (const [i, l] of lines.entries()) {
        const p = products.get(l.product_id)
        await t.insert('sale_items', { sale_id: saleId, ...l, name_ar: p.name_ar, name_en: p.name_en, barcode: p.barcode, list_price: p.price, net: cart.lines[i].net, cost: p.cost })
        await moveStock(t, { product_id: p.id, qty: -l.qty, kind: 'sale', ref_id: saleId, user_id: user.id })
      }
      return brief({ id: saleId, ...row })
    })
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return brief(await again())
    throw e
  }
}

/** `own` limits someone to the receipts they made. */
export async function getSale(db, id, { showCost, own } = {}) {
  const sale = await db.one('SELECT s.*, u.name cashier, c.name customer FROM sales s JOIN users u ON u.id = s.user_id LEFT JOIN customers c ON c.id = s.customer_id WHERE s.id = ?', [id])
  if (!sale || (own && sale.user_id !== own)) throw new Refuse('not_found', 404)
  sale.items = await db.q('SELECT * FROM sale_items WHERE sale_id = ? ORDER BY id', [id])
  if (!showCost) sale.items.forEach(i => { delete i.cost })
  sale.refunds = await db.q('SELECT r.*, u.name cashier FROM refunds r JOIN users u ON u.id = r.user_id WHERE sale_id = ? ORDER BY r.id', [id])
  return sale
}

export const listSales = (db, [a, z], q, own = null) => {
  const find = String(q || '').trim()
  const cols = `SELECT s.*, u.name cashier, c.name customer, (SELECT COALESCE(SUM(total), 0) FROM refunds WHERE sale_id = s.id) refunded,
    (SELECT SUM(qty) FROM sale_items WHERE sale_id = s.id) pieces
    FROM sales s JOIN users u ON u.id = s.user_id LEFT JOIN customers c ON c.id = s.customer_id`
  const mine = own ? ' AND s.user_id = ' + Number(own) : ''
  if (/^\d+$/.test(find)) return db.q(`${cols} WHERE s.id = ?${mine}`, [Number(find)])
  return db.q(`${cols} WHERE s.created_at >= ? AND s.created_at < ? AND (? = '' OR c.name LIKE ? OR u.name LIKE ?)${mine} ORDER BY s.created_at DESC, s.id DESC LIMIT 1000`, [a, z, find, `%${find}%`, `%${find}%`])
}

export async function refundSale(db, user, saleId, b) {
  const key = uuid(b.uuid), method = oneOf(b.method, ['cash', 'card', 'credit'], 'method')
  if (!Array.isArray(b.items) || !b.items.length) throw new Refuse('empty_list')
  return db.tx(async t => {
    const sale = await t.one('SELECT * FROM sales WHERE id = ? FOR UPDATE', [saleId])
    if (!sale || (!makeCan(user)('sales.all') && sale.user_id !== user.id)) throw new Refuse('not_found', 404)
    const old = await t.one('SELECT id, total FROM refunds WHERE uuid = ?', [key])
    if (old) return old
    if (method === 'credit' && !sale.customer_id) throw new Refuse('customer_required')
    if (method !== 'credit' && sale.credit > 0) {
      const { balance } = await t.one(`SELECT ${BALANCE_SQL} balance FROM customers c WHERE c.id = ?`, [sale.customer_id])
      if (balance > 0) throw new Refuse('refund_to_debt')
    }
    const items = new Map((await t.q('SELECT * FROM sale_items WHERE sale_id = ?', [saleId])).map(i => [i.id, i]))
    const back = b.items.map(r => {
      const it = items.get(r.sale_item_id), qty = int(r.qty, 'qty', { min: 1 })
      if (!it) throw new Refuse('unknown_product')
      if (it.refunded + qty > it.qty) throw new Refuse('refund_too_many')
      const amount = refundAmount(it, qty)
      it.refunded += qty
      return { it, qty, amount, restock: r.restock ? 1 : 0 }
    })
    await lockProducts(t, back.map(r => r.it.product_id))
    const total = back.reduce((s, r) => s + r.amount, 0), shift = await openShift(t, user.id)
    const id = await t.insert('refunds', { uuid: key, sale_id: saleId, user_id: user.id, shift_id: shift?.id ?? null, method, total, created_at: new Date() })
    for (const r of back) {
      await t.insert('refund_items', { refund_id: id, sale_item_id: r.it.id, qty: r.qty, amount: r.amount, restock: r.restock })
      await t.q('UPDATE sale_items SET refunded = refunded + ? WHERE id = ?', [r.qty, r.it.id])
      if (r.restock) await moveStock(t, { product_id: r.it.product_id, qty: r.qty, kind: 'refund', ref_id: id, user_id: user.id })
    }
    return { id, total }
  })
}
