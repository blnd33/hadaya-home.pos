import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startShop, sale } from './helper.js'
import { localDay } from '../server/time.js'
let s, n = 0; before(async () => { s = await startShop() }); after(() => s.stop())
const today = localDay(new Date()), range = `from=${today}&to=${today}`
async function person(perms) {
  const username = `p${++n}`, made = await s.owner.post('/users', { name: username, username, password: 'test-pass-9', role: 'cashier', perms, max_discount: 0 })
  const c = s.client(); await c.post('/login', { username, password: 'test-pass-9' }); return Object.assign(c, { id: made.data.id })
}
const debt = async () => {
  const c = (await s.owner.post('/customers', { name: 'Owes', note: 'private note' })).data, p = await s.product()
  await s.owner.post('/sales', sale([{ product_id: p.id, qty: 1, price: 10000 }], { customer_id: c.id, payments: { cash: 0, card: 0, credit: 10000 } })); return c
}

test('delivery totals are hidden from people who cannot see costs', async () => {
  const p = await s.product(), c = await person(['stock.view', 'stock.receive'])
  await s.owner.post('/purchases', { items: [{ product_id: p.id, qty: 2, cost: 5000 }] })
  assert.equal('total' in (await c.get('/purchases')).data[0], false)
  assert.equal((await s.owner.get('/purchases')).data[0].total, 10000)
})
test('a customer who still owes money cannot be deleted', async () => {
  const c = await debt()
  assert.equal((await s.owner.del(`/customers/${c.id}`)).error, 'customer_owes')
  await s.owner.post(`/customers/${c.id}/pay`, { amount: 10000, method: 'cash' })
  assert.equal((await s.owner.del(`/customers/${c.id}`)).status, 200)
})
test("the users list hides what others sold from people who cannot see others' receipts", async () => {
  const c = await person(['users.view'])
  assert.ok((await c.get('/users')).data.every(u => !('sold' in u) && !('sales' in u)))
  assert.ok((await s.owner.get('/users')).data.every(u => 'sold' in u))
})
test('reports leave out staff sales and expenses the reader may not see', async () => {
  const d = (await (await person(['reports.view'])).get(`/reports?${range}`)).data
  for (const k of ['cashiers', 'expenses']) assert.equal(k in d, false, k)
  for (const k of ['expenses', 'profit', 'cost']) assert.equal(k in d.summary, false, k)
})
test('someone limited to their own sales is not shown a shop-wide profit', async () => {
  const c = await person(['dashboard.view', 'sales.view', 'products.view', 'products.cost', 'expenses.view', 'expenses.all'])
  assert.equal('profit' in (await c.get(`/dashboard?${range}`)).data.now, false)
})
test('private customer notes need the customers page', async () => {
  await debt(); const c = await person(['sell.view', 'sell.debt'])
  assert.ok((await c.get('/catalog')).data.customers.every(x => !('note' in x)))
})
test('a sale that belongs to someone else is not recorded under this person', async () => {
  const p = await s.product(), a = await person(['sell.view']), b = await person(['sell.view'])
  const waiting = sale([{ product_id: p.id, qty: 1, price: 10000 }], { user_id: a.id })
  assert.equal((await b.post('/sales', waiting)).status, 401)
  assert.equal((await a.post('/sales', waiting)).status, 200)
})
