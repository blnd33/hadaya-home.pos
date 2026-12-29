import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startShop, sale } from './helper.js'
import { ALL, ROLES, cleanPerms, makeCan } from '../shared/permissions.js'

let s, p
before(async () => { s = await startShop(); p = await s.product({ cost: 4000, stock: 50 }) }); after(() => s.stop())
let n = 0
/** Signs in a new person with exactly these permissions. */
const person = async (perms, over = {}) => {
  const username = `u${++n}`, r = await s.owner.post('/users', { name: username, username, password: 'test-pass-9', role: 'cashier', perms, max_discount: 10, ...over })
  assert.equal(r.status, 200, JSON.stringify(r))
  const c = s.client(); assert.equal((await c.post('/login', { username, password: 'test-pass-9' })).status, 200)
  return Object.assign(c, { id: r.data.id, username })
}

test('every role only uses permissions that exist', () => {
  for (const r of Object.values(ROLES)) for (const x of r.perms) assert.ok(ALL.includes(x), x)
})
test('an action without its page is dropped, and unknown names are ignored', () => {
  assert.deepEqual(cleanPerms(['products.edit', 'sales.view', 'sales.refund', 'nonsense']), ['sales.view', 'sales.refund'])
})
test('the owner can do everything, others only what is listed', () => {
  assert.equal(makeCan({ role: 'admin', perms: [] })('users.edit'), true)
  assert.equal(makeCan({ role: 'cashier', perms: ['sell.view'] })('reports.view'), false)
  assert.equal(makeCan(null)('sell.view'), false)
})

test('each page is closed without its permission and open with it', async () => {
  const none = await person([]), someone = await person([])
  const allow = perms => s.owner.put(`/users/${someone.id}`, { name: 'S', username: someone.username, role: 'cashier', perms })
  const day = '?from=2026-01-01&to=2026-01-02'
  for (const [perms, method, url, body] of [
    [['dashboard.view'], 'get', '/dashboard' + day], [['sales.view'], 'get', '/sales' + day], [['customers.view'], 'get', '/customers'],
    [['expenses.view'], 'get', '/expenses' + day], [['reports.view'], 'get', '/reports' + day], [['users.view'], 'get', '/users'],
    [['drawer.view', 'drawer.all'], 'get', '/shifts'], [['drawer.view'], 'get', '/shifts/current'], [['stock.view'], 'get', `/stock/moves?product_id=${p.id}`],
    [['stock.view', 'stock.receive'], 'get', '/purchases'], [['products.view', 'products.excel'], 'get', '/export/products.xlsx'],
    [['stock.view', 'stock.count'], 'post', '/stock/adjust', { product_id: p.id, mode: 'add', qty: 1 }],
    [['stock.view', 'stock.receive'], 'post', '/purchases', { items: [{ product_id: p.id, qty: 1, cost: 4000 }] }],
    [['products.view', 'products.add'], 'post', '/products', { name_ar: 'جديد', price: 1000 }],
    [['customers.view', 'customers.add'], 'post', '/customers', { name: 'A' }],
    [['suppliers.view', 'suppliers.add'], 'post', '/suppliers', { name: 'A' }],
    [['settings.view'], 'put', '/settings', { phone: '0750' }]
  ]) {
    const shut = await none[method](url, body)
    assert.equal(shut.status, 403, url); assert.equal(shut.error, 'not_allowed', url)
    await allow(perms); assert.equal((await someone[method](url, body)).status, 200, url)
  }
})
test('seeing a page does not allow changing it', async () => {
  const c = await person(['products.view', 'customers.view', 'suppliers.view', 'stock.view', 'users.view'])
  for (const [m, u, b] of [['put', `/products/${p.id}`, p], ['del', `/products/${p.id}`], ['post', '/customers', { name: 'x' }], ['post', '/stock/adjust', { product_id: p.id, mode: 'set', qty: 0 }], ['post', '/users', { name: 'x', username: 'xx', password: 'test-pass-9', role: 'cashier' }]])
    assert.equal((await c[m](u, b)).status, 403, u)
})
test('costs are hidden and kept when someone without cost access edits a product', async () => {
  const c = await person(['products.view', 'products.edit']), x = await s.product({ cost: 7000 })
  assert.equal('cost' in (await c.get('/catalog')).data.products[0], false)
  assert.equal((await c.put(`/products/${x.id}`, { ...x, price: 12000, cost: 1 })).status, 200)
  const now = (await s.owner.get('/catalog')).data.products.find(q => q.id === x.id)
  assert.equal(now.price, 12000); assert.equal(now.cost, 7000)
})
test('reports hide profit without cost access', async () => {
  const c = await person(['reports.view']), d = (await c.get('/reports')).data
  assert.equal('profit' in d.summary, false); assert.equal('cost' in d.summary, false); assert.equal('at_cost' in d.stock, false)
  assert.equal(d.products.some(x => 'cost' in x), false)
})
test('people without "all receipts" see and refund only their own sales', async () => {
  const mine = await person(['sell.view', 'sales.view', 'sales.refund'])
  const theirs = (await s.owner.post('/sales', sale([{ product_id: p.id, qty: 1, price: p.price }]))).data
  const own = (await mine.post('/sales', sale([{ product_id: p.id, qty: 1, price: p.price }]))).data
  assert.deepEqual((await mine.get('/sales')).data.map(x => x.id), [own.id])
  assert.equal((await mine.get('/sales?q=' + theirs.id)).data.length, 0)
  assert.equal((await mine.get('/sales/' + theirs.id)).status, 404)
  assert.equal((await mine.post(`/sales/${theirs.id}/refund`, { uuid: crypto.randomUUID(), method: 'cash', items: [{ sale_item_id: 1, qty: 1 }] })).status, 404)
})
test('refunds need their own permission', async () => {
  const c = await person(['sell.view', 'sales.view'])
  const x = (await c.post('/sales', sale([{ product_id: p.id, qty: 1, price: p.price }]))).data
  assert.equal((await c.post(`/sales/${x.id}/refund`, { uuid: crypto.randomUUID(), method: 'cash', items: [] })).status, 403)
})
test('selling on debt needs its own permission', async () => {
  const cust = (await s.owner.post('/customers', { name: 'Debt' })).data.id
  const debt = () => sale([{ product_id: p.id, qty: 1, price: p.price }], { customer_id: cust, payments: { cash: 0, card: 0, credit: p.price } })
  assert.equal((await (await person(['sell.view'])).post('/sales', debt())).status, 403)
  assert.equal((await (await person(['sell.view', 'sell.debt'])).post('/sales', debt())).status, 200)
})
test('a low total is marked for review by each person\'s own limit', async () => {
  const at = price => sale([{ product_id: p.id, qty: 1, price }])
  const free = await person(['sell.view', 'sell.discount'], { max_discount: 30 }), none = await person(['sell.view'], { max_discount: 30 })
  assert.equal((await free.post('/sales', at(7500))).data.flagged, 0)
  assert.equal((await free.post('/sales', at(6000))).data.flagged, 1)
  assert.equal((await none.post('/sales', at(9500))).data.flagged, 1)
  assert.equal((await none.post('/sales', at(10000))).data.flagged, 0)
})
test('customer phone numbers and suppliers are not sent to people who cannot use them', async () => {
  const d = (await (await person(['products.view'])).get('/catalog')).data
  assert.deepEqual(d.customers, []); assert.deepEqual(d.suppliers, [])
})
test('the supplier list shows delivery totals only to people who see costs', async () => {
  const id = (await s.owner.post('/suppliers', { name: 'S' })).data.id
  await s.owner.post('/purchases', { supplier_id: id, items: [{ product_id: p.id, qty: 2, cost: 4000 }] })
  const full = (await s.owner.get('/suppliers')).data.find(x => x.id === id)
  assert.equal(full.deliveries, 1); assert.equal(full.total, 8000)
  assert.equal('total' in (await (await person(['suppliers.view'])).get('/suppliers')).data[0], false)
})
