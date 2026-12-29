import { Refuse, int, text, oneOf } from './check.js'

/** The only way stock changes: the number and its history move together. */
export async function moveStock(t, { product_id, qty, kind, ref_id = null, note = '', user_id }) {
  if (!qty) return
  await t.q('UPDATE products SET stock = stock + ? WHERE id = ?', [qty, product_id])
  await t.insert('stock_moves', { product_id, qty, kind, ref_id, note, user_id, created_at: new Date() })
}

/** Locks products in id order, so two sales never wait on each other in a loop. */
export async function lockProducts(t, ids) {
  const uniq = [...new Set(ids)].sort((a, b) => a - b)
  const rows = await t.q('SELECT * FROM products WHERE id IN (?) ORDER BY id FOR UPDATE', [uniq])
  if (rows.length !== uniq.length) throw new Refuse('unknown_product')
  return new Map(rows.map(p => [p.id, p]))
}

export const adjustStock = (db, user, b) => db.tx(async t => {
  const id = int(b.product_id, 'product'), mode = oneOf(b.mode, ['set', 'add'], 'mode')
  const qty = int(b.qty, 'qty', { min: mode === 'set' ? 0 : -1e6, max: 1e6 })
  const p = (await lockProducts(t, [id])).get(id)
  await moveStock(t, { product_id: id, qty: mode === 'set' ? qty - p.stock : qty, kind: 'adjust', note: text(b.note, 'note'), user_id: user.id })
  return { stock: mode === 'set' ? qty : p.stock + qty }
})

export const receivePurchase = (db, user, b) => db.tx(async t => {
  if (!Array.isArray(b.items) || !b.items.length) throw new Refuse('empty_list')
  const items = b.items.map(i => ({ product_id: int(i.product_id, 'product'), qty: int(i.qty, 'qty', { min: 1, max: 1e6 }), cost: int(i.cost, 'cost') }))
  const products = await lockProducts(t, items.map(i => i.product_id))
  const id = await t.insert('purchases', { supplier_id: b.supplier_id ? int(b.supplier_id, 'supplier') : null, user_id: user.id, total: items.reduce((s, i) => s + i.qty * i.cost, 0), note: text(b.note, 'note', { max: 300 }), created_at: new Date() })
  for (const i of items) {
    const p = products.get(i.product_id)
    const onHand = Math.max(0, p.stock)
    // Unknown (0) cost can't be averaged, so the first real cost replaces it.
    const cost = !i.cost ? p.cost : !p.cost ? i.cost : Math.round((onHand * p.cost + i.qty * i.cost) / (onHand + i.qty))
    await t.insert('purchase_items', { purchase_id: id, ...i })
    await t.q('UPDATE products SET cost = ? WHERE id = ?', [cost, p.id])
    await moveStock(t, { product_id: p.id, qty: i.qty, kind: 'purchase', ref_id: id, user_id: user.id })
    p.cost = cost; p.stock += i.qty
  }
  return { id }
})
