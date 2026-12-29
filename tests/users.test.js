import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startShop } from './helper.js'
import { ROLES, cleanPerms } from '../shared/permissions.js'
import { createDb } from '../server/db.js'

let s
before(async () => { s = await startShop() }); after(() => s.stop())
let n = 0
/** Signs in a new person with exactly these permissions. */
const person = async (perms, over = {}) => {
  const username = `u${++n}`, r = await s.owner.post('/users', { name: username, username, password: 'test-pass-9', role: 'cashier', perms, max_discount: 10, ...over })
  assert.equal(r.status, 200, JSON.stringify(r))
  const c = s.client(); assert.equal((await c.post('/login', { username, password: 'test-pass-9' })).status, 200)
  return Object.assign(c, { id: r.data.id, username })
}

test('someone who manages users cannot give more than they have', async () => {
  const boss = await person(['users.view', 'users.add', 'users.edit', 'sell.view'], { max_discount: 5 })
  const make = over => boss.post('/users', { name: 'n', username: 'n' + ++n, password: 'test-pass-9', role: 'cashier', perms: ['sell.view'], max_discount: 5, ...over })
  assert.equal((await make({})).status, 200)
  assert.equal((await make({ role: 'admin' })).status, 403)
  assert.equal((await make({ perms: ['sell.view', 'reports.view'] })).status, 403)
  assert.equal((await make({ max_discount: 50 })).status, 403)
  assert.equal((await make({ perms: undefined })).status, 403) // the cashier preset is more than this person has
})
test('someone who manages users cannot touch the owner, stronger users or their own access', async () => {
  const boss = await person(['users.view', 'users.edit', 'sell.view']), strong = await person(['reports.view'])
  const all = (await s.owner.get('/users')).data, find = id => all.find(u => u.id === id)
  const owner = all.find(u => u.role === 'admin')
  assert.equal((await boss.put(`/users/${owner.id}`, { ...owner, password: 'stolen-pass' })).status, 403)
  assert.equal((await boss.put(`/users/${strong.id}`, { ...find(strong.id), perms: [], password: 'stolen-pass' })).status, 403)
  assert.equal((await boss.put(`/users/${boss.id}`, { ...find(boss.id), max_discount: 0 })).status, 403)
})
test('new permissions work straight away without signing in again', async () => {
  const c = await person(['sell.view']); assert.equal((await c.get('/reports')).status, 403)
  const u = (await s.owner.get('/users')).data.find(x => x.id === c.id)
  await s.owner.put(`/users/${c.id}`, { ...u, perms: ['reports.view'] })
  assert.equal((await c.get('/reports')).status, 200)
  assert.deepEqual((await c.get('/me')).data.perms, ['reports.view'])
})
test('a role without custom changes follows its preset', async () => {
  await s.owner.post('/users', { name: 'K', username: 'keeper', password: 'test-pass-9', role: 'stock' })
  const u = (await s.owner.get('/users')).data.find(x => x.username === 'keeper')
  assert.deepEqual(u.perms, cleanPerms(ROLES.stock.perms)); assert.equal(u.custom, false)
})
test('anyone can change their own password with the current one', async () => {
  const c = await person(['sell.view'])
  assert.equal((await c.put('/me/password', { current: 'wrong-pass', password: 'test-pass-10' })).error, 'wrong_password')
  assert.equal((await c.put('/me/password', { current: 'test-pass-9', password: 'test-pass-10' })).status, 200)
  assert.equal((await c.get('/me')).status, 200) // stays signed in here
  assert.equal((await s.client().post('/login', { username: c.username, password: 'test-pass-9' })).status, 401)
  assert.equal((await s.client().post('/login', { username: c.username, password: 'test-pass-10' })).status, 200)
})

test('a shop from the first version keeps its cashiers and their rules', async () => {
  const old = await startShop()
  try {
    await old.db.q('ALTER TABLE users DROP COLUMN perms, DROP COLUMN max_discount, DROP COLUMN last_login')
    await old.db.q("ALTER TABLE users MODIFY role ENUM('admin','cashier') NOT NULL")
    await old.db.q("INSERT INTO users SET name = 'Old', username = 'old', password_hash = 'x', role = 'cashier'")
    await old.db.q("REPLACE INTO settings (k, v) VALUES ('cashier_max_discount', '15'), ('cashier_refund', 'true')")
    const again = await createDb({ ...old.conn }); await again.end()
    const u = (await old.owner.get('/users')).data.find(x => x.username === 'old')
    assert.equal(u.max_discount, 15); assert.ok(u.perms.includes('sales.refund')); assert.ok(u.perms.includes('sell.view'))
    const twice = await createDb({ ...old.conn }); await twice.end() // running again changes nothing
    assert.equal((await old.owner.get('/users')).data.length, 2)
  } finally { await old.stop() }
})

test('an upgrade that was cut short finishes on the next start', async () => {
  const old = await startShop()
  try {
    await old.db.q('ALTER TABLE users DROP COLUMN perms')
    await old.db.q('ALTER TABLE users ADD COLUMN perms_new TEXT NULL')
    await old.db.q("INSERT INTO users SET name = 'Old', username = 'old', password_hash = 'x', role = 'cashier'")
    await old.db.q("REPLACE INTO settings (k, v) VALUES ('cashier_refund', 'true')")
    const again = await createDb({ ...old.conn }); await again.end()
    assert.ok((await old.owner.get('/users')).data.find(x => x.username === 'old').perms.includes('sales.refund'))
  } finally { await old.stop() }
})
