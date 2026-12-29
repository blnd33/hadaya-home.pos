import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startShop, sale } from './helper.js'
let s, c; before(async () => { s = await startShop({ env: { SETUP_CODE: 'right-code' } }); c = await s.cashier() }); after(() => s.stop())

test('nobody can create a second owner through setup', async () => {
  assert.equal((await s.client().post('/setup', { code: 'right-code', name: 'X', username: 'x', password: 'long-enough' })).status, 403)
})
test('visitors who are not signed in see nothing', async () => {
  for (const u of ['/catalog', '/sales', '/reports?from=2026-01-01&to=2026-01-02', '/users', '/export/products.xlsx']) assert.equal((await s.client().get(u)).status, 401)
})
test('a cashier cannot reach owner pages or see costs', async () => {
  for (const u of ['/reports?from=2026-01-01&to=2026-01-02', '/users', '/purchases', '/dashboard', '/export/products.xlsx']) assert.equal((await c.get(u)).status, 403)
  const p = await s.product()
  assert.equal((await c.put(`/products/${p.id}`, { ...p, price: 1 })).status, 403)
  assert.equal('cost' in (await c.get('/catalog')).data.products[0], false)
  const made = await c.post('/sales', sale([{ product_id: p.id, qty: 1, price: p.price }]))
  assert.equal('cost' in (await c.get(`/sales/${made.data.id}`)).data.items[0], false)
})
test('a cashier discount above the limit is marked for review', async () => {
  const p = await s.product(), line = price => [{ product_id: p.id, qty: 1, price, discount: 0 }]
  assert.equal((await c.post('/sales', sale(line(9500)))).data.flagged, 0)
  assert.equal((await c.post('/sales', sale(line(5000)))).data.flagged, 1)
})
test('switching a user off signs them out', async () => {
  await s.owner.post('/users', { name: 'T', username: 'temp', password: 'test-pass-3', role: 'cashier' })
  const t = s.client(); await t.post('/login', { username: 'temp', password: 'test-pass-3' })
  assert.equal((await t.get('/me')).status, 200)
  const u = (await s.owner.get('/users')).data.find(x => x.username === 'temp')
  await s.owner.put(`/users/${u.id}`, { ...u, active: 0 })
  assert.equal((await t.get('/me')).status, 401)
})
test('the last owner cannot be switched off', async () => {
  const u = (await s.owner.get('/users')).data.find(x => x.role === 'admin')
  assert.equal((await s.owner.put(`/users/${u.id}`, { ...u, active: 0 })).error, 'last_owner')
})
test('repeated wrong passwords are slowed down', async () => {
  let last; for (let i = 0; i < 12; i++) last = await s.client().post('/login', { username: 'nobody', password: 'wrong' })
  assert.equal(last.status, 429)
})
