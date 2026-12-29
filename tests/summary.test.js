import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startShop, sale } from './helper.js'
import { localDay } from '../server/time.js'
let s, p, cashier
const day = n => localDay(new Date(Date.now() - n * 86400e3)), ago = n => new Date(Date.now() - n * 86400e3)
const get = async (who, from, to) => (await who.get(`/sales/summary?from=${from}&to=${to}`)).data
before(async () => {
  s = await startShop(); p = await s.product({ cost: 4000, price: 10000, stock: 500 }); cashier = await s.cashier()
  const line = (qty, discount = 0) => [{ product_id: p.id, qty, price: 10000, discount }]
  // The server refuses sales dated this far back, so the date is moved in the database.
  const old = (await s.owner.post('/sales', sale(line(1)))).data.id
  await s.db.q('UPDATE sales SET created_at = ? WHERE id = ?', [ago(600), old])
  await s.owner.post('/sales', sale(line(2), { created_at: ago(1), payments: { cash: 0, card: 20000, credit: 0 } }))
  const id = (await s.owner.post('/sales', sale(line(3)))).data.id
  await cashier.post('/sales', sale(line(1)))
  const it = (await s.owner.get(`/sales/${id}`)).data.items[0]
  await s.owner.post(`/sales/${id}/refund`, { uuid: crypto.randomUUID(), method: 'cash', items: [{ sale_item_id: it.id, qty: 1, restock: true }] })
})
after(() => s.stop())

test('one day has its own sales, returns and payments', async () => {
  const { summary: d, cashiers } = await get(s.owner, day(0), day(0))
  assert.deepEqual([d.count, d.pieces, d.gross, d.refunds, d.net], [2, 3, 40000, 10000, 30000])
  assert.equal(d.cash + d.card + d.credit, d.gross); assert.equal(d.gross - d.refunds, d.net)
  assert.deepEqual(cashiers.map(c => c.total), [30000, 10000])
  assert.equal((await get(s.owner, day(1), day(1))).summary.card, 20000)
})
test('all time runs from the first sale, however long ago', async () => {
  const { first } = await get(s.owner, day(0), day(0))
  assert.equal(first, day(600))
  const { summary: d } = await get(s.owner, first, day(0))
  assert.deepEqual([d.count, d.gross, d.net], [4, 70000, 60000])
})
test('cost, profit and expenses are never on it', async () => {
  const { summary } = await get(s.owner, day(0), day(0))
  for (const k of ['cost', 'unknown_cost', 'profit', 'expenses']) assert.equal(k in summary, false, k)
})
test('someone limited to their own receipts gets only their own numbers', async () => {
  await s.owner.post('/users', { name: 'Own', username: 'own', password: 'test-pass-9', role: 'cashier', perms: ['sell.view', 'sales.view'] })
  const c = s.client(); await c.post('/login', { username: 'own', password: 'test-pass-9' })
  const none = await get(c, day(600), day(0))
  assert.equal(none.summary.count, 0); assert.equal(none.first, null); assert.equal('cashiers' in none, false)
  await c.post('/sales', sale([{ product_id: p.id, qty: 1, price: 10000 }]))
  const one = await get(c, day(600), day(0)); assert.equal(one.summary.gross, 10000); assert.equal(one.first, day(0))
})
test('it needs permission to see sales', async () => {
  await s.owner.post('/users', { name: 'No', username: 'nosales', password: 'test-pass-9', role: 'cashier', perms: ['sell.view'] })
  const c = s.client(); await c.post('/login', { username: 'nosales', password: 'test-pass-9' })
  assert.equal((await c.get('/sales/summary')).status, 403)
})
