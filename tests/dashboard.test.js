import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startShop, sale } from './helper.js'
import { localDay } from '../server/time.js'
let s, p, cashier
const today = localDay(new Date()), yesterday = localDay(new Date(Date.now() - 86400e3))
const back = h => new Date(Date.now() - h * 3600e3)
before(async () => {
  s = await startShop(); p = await s.product({ cost: 4000, stock: 3, low_stock: 2 }); cashier = await s.cashier()
  const line = (qty, price = p.price) => [{ product_id: p.id, qty, price }]
  await s.owner.post('/sales', sale(line(1)))
  await cashier.post('/sales', sale(line(2)))
  await s.owner.post('/sales', sale(line(1), { payments: { cash: 0, card: 10000, credit: 0 }, created_at: back(24) }))
  await s.owner.post('/expenses', { amount: 5000, category: 'rent' })
  await s.product({ name_ar: 'نافد', stock: 0 })
  const c = (await s.owner.post('/customers', { name: 'Owing' })).data.id
  await s.owner.post('/sales', sale(line(1), { customer_id: c, payments: { cash: 0, card: 0, credit: 10000 } }))
})
after(() => s.stop())

test('today is compared with the day before', async () => {
  const d = (await s.owner.get(`/dashboard?from=${today}&to=${today}`)).data
  assert.equal(d.now.net, 40000); assert.equal(d.now.count, 3); assert.equal(d.now.pieces, 4)
  assert.equal(d.now.profit, 40000 - 16000 - 5000); assert.equal(d.now.expenses, 5000)
  assert.equal(d.before.net, 10000); assert.deepEqual(d.before_range, { from: yesterday, to: yesterday })
  assert.deepEqual([d.now.cash, d.now.card, d.now.credit], [30000, 0, 10000])
})
test('one day is drawn by hour, longer ranges by day, and both add up', async () => {
  const sum = l => l.reduce((a, x) => a + x, 0)
  const d = (await s.owner.get(`/dashboard?from=${today}&to=${today}`)).data
  assert.equal(d.trend.by, 'hour'); assert.equal(d.trend.now.length, 24); assert.equal(sum(d.trend.now), 40000); assert.equal(sum(d.trend.before), 10000)
  const w = (await s.owner.get(`/dashboard?from=${yesterday}&to=${today}`)).data
  assert.equal(w.trend.by, 'day'); assert.deepEqual(w.trend.now, [10000, 40000]); assert.deepEqual(w.trend.labels, [yesterday, today])
})
test('it lists what needs attention', async () => {
  const d = (await s.owner.get(`/dashboard?from=${today}&to=${today}`)).data
  assert.equal(d.alerts.out, 2); assert.equal(d.low[0].stock <= 0, true)
  assert.equal(d.debts.total, 10000); assert.equal(d.debts.people[0].name, 'Owing')
  assert.equal(d.recent.length, 4); assert.equal(d.top[0].id, p.id); assert.equal(d.cashiers.length, 2)
})
test('someone limited to their own receipts gets only their own numbers', async () => {
  await s.owner.post('/users', { name: 'Own', username: 'own', password: 'test-pass-9', role: 'cashier', perms: ['dashboard.view', 'sales.view'] })
  const c = s.client(); await c.post('/login', { username: 'own', password: 'test-pass-9' })
  const d = (await c.get(`/dashboard?from=${today}&to=${today}`)).data
  assert.equal(d.own, true); assert.equal(d.now.net, 0); assert.deepEqual(d.recent, [])
  for (const k of ['debts', 'low', 'cashiers', 'drawers', 'stock']) assert.equal(k in d, false, k)
  assert.equal('profit' in d.now, false); assert.equal('expenses' in d.now, false)
})
