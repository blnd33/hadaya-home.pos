import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startShop, sale } from './helper.js'
import { dayRange, localDay } from '../server/time.js'
let s; before(async () => { s = await startShop() }); after(() => s.stop())
const L = (p, qty = 1, over = {}) => ({ product_id: p.id, qty, price: p.price, discount: 0, ...over })

test('a sale lowers stock and is saved with its total', async () => {
  const p = await s.product()
  const r = await s.owner.post('/sales', sale([L(p, 3)]))
  assert.equal(r.status, 200); assert.equal(r.data.total, 30000)
  assert.equal(await s.stockOf(p.id), 7)
})
test('sending the same offline sale twice records it once', async () => {
  const p = await s.product(), body = sale([L(p, 2)])
  const [a, b] = await Promise.all([s.owner.post('/sales', body), s.owner.post('/sales', body)])
  const c = await s.owner.post('/sales', body)
  assert.deepEqual([a.status, b.status, c.status], [200, 200, 200])
  assert.equal(a.data.id, b.data.id); assert.equal(a.data.id, c.data.id)
  assert.equal(await s.stockOf(p.id), 8)
})
test('sales at the same moment never lose stock changes', async () => {
  const p = await s.product({ stock: 50 }), q = await s.product({ stock: 50 })
  const rs = await Promise.all(Array.from({ length: 10 }, (_, i) => s.owner.post('/sales', sale(i % 2 ? [L(p), L(q)] : [L(q), L(p)]))))
  assert.ok(rs.every(r => r.status === 200))
  assert.equal(await s.stockOf(p.id), 40); assert.equal(await s.stockOf(q.id), 40)
})
test('payments must match the total', async () => {
  const p = await s.product()
  const r = await s.owner.post('/sales', sale([L(p)], { payments: { cash: 1, card: 0, credit: 0 } }))
  assert.equal(r.status, 400); assert.equal(r.error, 'payment_mismatch'); assert.equal(await s.stockOf(p.id), 10)
})
test('zero, negative and fractional quantities are refused', async () => {
  const p = await s.product()
  for (const qty of [0, -1, 1.5]) assert.equal((await s.owner.post('/sales', sale([L(p, qty)]))).status, 400)
})
test('selling on debt needs a customer and raises what they owe', async () => {
  const p = await s.product(), pay = { cash: 4000, card: 0, credit: 6000 }
  assert.equal((await s.owner.post('/sales', sale([L(p)], { payments: pay }))).error, 'customer_required')
  const c = (await s.owner.post('/customers', { name: 'Sara' })).data
  await s.owner.post('/sales', sale([L(p)], { payments: pay, customer_id: c.id }))
  await s.owner.post(`/customers/${c.id}/pay`, { amount: 2000, method: 'cash' })
  assert.equal((await s.owner.get('/customers')).data.find(x => x.id === c.id).balance, 4000)
})
test('a refund returns stock and discounted money, and cannot repeat', async () => {
  const p = await s.product()
  const made = await s.owner.post('/sales', sale([L(p, 2)], { discount: { type: 'amount', value: 2000 }, payments: { cash: 18000, card: 0, credit: 0 } }))
  const full = (await s.owner.get(`/sales/${made.data.id}`)).data
  const body = q => ({ uuid: crypto.randomUUID(), method: 'cash', items: [{ sale_item_id: full.items[0].id, qty: q, restock: true }] })
  const r = await s.owner.post(`/sales/${full.id}/refund`, body(1))
  assert.equal(r.data.total, 9000); assert.equal(await s.stockOf(p.id), 9)
  assert.equal((await s.owner.post(`/sales/${full.id}/refund`, body(2))).error, 'refund_too_many')
})
test('a damaged item can be refunded without going back to stock', async () => {
  const p = await s.product(), made = await s.owner.post('/sales', sale([L(p)]))
  const full = (await s.owner.get(`/sales/${made.data.id}`)).data
  await s.owner.post(`/sales/${full.id}/refund`, { uuid: crypto.randomUUID(), method: 'cash', items: [{ sale_item_id: full.items[0].id, qty: 1, restock: false }] })
  assert.equal(await s.stockOf(p.id), 9)
})
test('returning an unpaid item lowers the debt and gives no cash', async () => {
  const p = await s.product(), c = (await s.owner.post('/customers', { name: 'Ali' })).data
  const made = await s.owner.post('/sales', sale([L(p)], { payments: { cash: 0, card: 0, credit: 10000 }, customer_id: c.id }))
  const item = (await s.owner.get(`/sales/${made.data.id}`)).data.items[0]
  const go = method => s.owner.post(`/sales/${made.data.id}/refund`, { uuid: crypto.randomUUID(), method, items: [{ sale_item_id: item.id, qty: 1, restock: true }] })
  assert.equal((await go('cash')).error, 'refund_to_debt')
  assert.equal((await go('credit')).status, 200)
  assert.equal((await s.owner.get('/customers')).data.find(x => x.id === c.id).balance, 0)
})
test('drawer total counts opening, cash sales, debt payments, refunds and expenses', async () => {
  const p = await s.product()
  assert.equal((await s.owner.post('/shifts/open', { opening: 50000 })).status, 200)
  assert.equal((await s.owner.post('/shifts/open', { opening: 1 })).error, 'shift_already_open')
  const made = await s.owner.post('/sales', sale([L(p, 2)]))
  await s.owner.post('/sales', sale([L(p)], { payments: { cash: 0, card: 10000, credit: 0 } }))
  const item = (await s.owner.get(`/sales/${made.data.id}`)).data.items[0]
  await s.owner.post(`/sales/${made.data.id}/refund`, { uuid: crypto.randomUUID(), method: 'cash', items: [{ sale_item_id: item.id, qty: 1, restock: true }] })
  await s.owner.post('/expenses', { amount: 3000, category: 'Tea', from_drawer: true })
  const c = (await s.owner.post('/customers', { name: 'Zed' })).data
  await s.owner.post(`/customers/${c.id}/pay`, { amount: 1000, method: 'cash' })
  const r = await s.owner.post('/shifts/close', { counted: 57500 })
  assert.equal(r.data.expected, 58000); assert.equal(r.data.difference, -500)
})
test('a sale in the last second of the day stays on that day', async () => {
  const [, end] = dayRange(localDay(new Date(Date.now() - 86400e3))), day = localDay(new Date(end - 1)), p = await s.product()
  const r = await s.owner.post('/sales', sale([{ product_id: p.id, qty: 1, price: p.price }], { created_at: new Date(end - 300) }))
  const on = async d => (await s.owner.get(`/sales?from=${d}&to=${d}`)).data.some(x => x.id === r.data.id)
  assert.equal(r.status, 200); assert.deepEqual([await on(day), await on(localDay(end))], [true, false])
})
