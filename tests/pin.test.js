import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startShop } from './helper.js'
import { createDb } from '../server/db.js'
import { authModule } from '../server/auth.js'

let s, n = 0
before(async () => { s = await startShop() }); after(() => s.stop())
/** A new cashier, signed in with the password on their own device. */
const person = async (over = {}) => {
  const username = `p${++n}`, r = await s.owner.post('/users', { name: username, username, password: 'pw', role: 'cashier', ...over })
  assert.equal(r.status, 200, JSON.stringify(r))
  const c = s.client(); assert.equal((await c.post('/login', { username, password: 'pw' })).status, 200)
  return Object.assign(c, { id: r.data.id, username })
}
const row = async id => (await s.owner.get('/users')).data.find(u => u.id === id)

test('a password can be anything except empty', async () => {
  for (const password of ['1', 'هدايا', ' a ']) {
    const username = `any${++n}`
    assert.equal((await s.owner.post('/users', { name: 'n', username, password, role: 'cashier' })).status, 200)
    assert.equal((await s.client().post('/login', { username, password })).status, 200)
  }
  assert.equal((await s.owner.post('/users', { name: 'n', username: 'empty', password: '', role: 'cashier' })).error, 'short_password')
  assert.equal((await s.owner.post('/users', { name: 'n', username: 'long', password: 'ه'.repeat(37), role: 'cashier' })).error, 'long_password')
})
test('someone with a PIN taps their name and signs in with it', async () => {
  const c = await person({ pin: '1234' }); await c.post('/logout')
  assert.deepEqual((await c.get('/status')).data.people, [{ id: c.id, name: c.username, role: 'cashier' }])
  assert.equal((await c.post('/login/pin', { user_id: c.id, pin: '1234' })).status, 200)
  assert.equal((await c.get('/me')).data.id, c.id)
})
test('a device nobody signed in on shows no names and refuses PINs', async () => {
  const c = await person({ pin: '1234' }), other = s.client()
  assert.deepEqual((await other.get('/status')).data.people, [])
  assert.equal((await other.post('/login/pin', { user_id: c.id, pin: '1234' })).status, 401)
  await other.post('/login', { username: 'nobody', password: 'x' })
  assert.deepEqual((await other.get('/status')).data.people, [])
})
test('one device keeps the names of everyone who uses it', async () => {
  const a = await person({ pin: '1111' }), b = await person({ pin: '2222' })
  await a.post('/login', { username: b.username, password: 'pw' })
  assert.deepEqual((await a.get('/status')).data.people.map(p => p.id).sort((x, y) => x - y), [a.id, b.id])
  assert.equal((await a.post('/login/pin', { user_id: a.id, pin: '2222' })).error, 'wrong_pin')
  assert.equal((await a.post('/login/pin', { user_id: a.id, pin: '1111' })).data.id, a.id)
})
test('five wrong PINs, even at once, and the device needs the password again', async () => {
  const c = await person({ pin: '1234' }); await c.post('/logout')
  const tries = await Promise.all(Array.from({ length: 12 }, () => c.post('/login/pin', { user_id: c.id, pin: '0000' })))
  assert.equal(tries.filter(r => r.error === 'wrong_pin').length, 5)
  assert.equal((await c.post('/login/pin', { user_id: c.id, pin: '1234' })).error, 'pin_locked')
  assert.deepEqual((await c.get('/status')).data.people, [])
  await c.post('/login', { username: c.username, password: 'pw' }); await c.post('/logout')
  assert.equal((await c.post('/login/pin', { user_id: c.id, pin: '1234' })).status, 200)
})
test('a PIN is 4 to 6 digits and is never sent back', async () => {
  for (const pin of ['123', '1234567', '12a4', 1234]) assert.equal((await s.owner.post('/users', { name: 'n', username: 'bad', password: 'pw', pin, role: 'cashier' })).error, 'bad_pin')
  const c = await person({ pin: '987654' })
  for (const d of [(await c.get('/me')).data, await row(c.id), (await c.get('/catalog')).data.user]) { assert.equal(d.has_pin, true); assert.equal(JSON.stringify(d).includes('$2'), false); assert.equal('pin_hash' in d, false) }
})
test('anyone can set, change and remove their own PIN with their password', async () => {
  const c = await person()
  assert.equal((await c.get('/me')).data.has_pin, false)
  assert.equal((await c.put('/me/pin', { current: 'no', pin: '4321' })).error, 'wrong_password')
  assert.equal((await c.put('/me/pin', { current: 'pw', pin: '4321' })).status, 200)
  await c.post('/logout'); assert.equal((await c.post('/login/pin', { user_id: c.id, pin: '4321' })).status, 200)
  assert.equal((await c.put('/me/pin', { current: 'pw', pin_drawer: 0 })).status, 200)
  assert.deepEqual([(await c.get('/me')).data.has_pin, (await c.get('/me')).data.pin_drawer], [true, false])
  assert.equal((await c.put('/me/pin', { current: 'pw', remove: true })).status, 200)
  await c.post('/logout'); assert.deepEqual((await c.get('/status')).data.people, [])
  assert.equal((await c.post('/login/pin', { user_id: c.id, pin: '4321' })).status, 401)
})
test('saving a person without touching the PIN keeps it, and it can be removed', async () => {
  const c = await person({ pin: '1234' })
  await s.owner.put(`/users/${c.id}`, { ...await row(c.id), name: 'Renamed', pin: '' })
  assert.equal((await row(c.id)).has_pin, true); assert.equal((await c.get('/me')).status, 200)
  await s.owner.put(`/users/${c.id}`, { ...await row(c.id), remove_pin: true })
  assert.equal((await row(c.id)).has_pin, false)
})
test('someone who cannot change a person cannot set their PIN', async () => {
  const boss = await person({ perms: ['users.view', 'users.edit', 'sell.view'] }), owner = (await s.owner.get('/users')).data.find(u => u.role === 'admin')
  assert.equal((await boss.put(`/users/${owner.id}`, { ...owner, pin: '1111' })).status, 403)
  assert.equal((await row(owner.id)).has_pin, false)
})
test('a new password or switching someone off ends their PIN on every device', async () => {
  const a = await person({ pin: '1234' }), b = await person({ pin: '1234' })
  await s.owner.put(`/users/${a.id}`, { ...await row(a.id), password: 'new' })
  await s.owner.put(`/users/${b.id}`, { ...await row(b.id), active: 0 })
  for (const c of [a, b]) { assert.deepEqual((await c.get('/status')).data.people, []); assert.equal((await c.post('/login/pin', { user_id: c.id, pin: '1234' })).status, 401) }
})
test('changing your own password keeps the PIN here and ends it on other devices', async () => {
  const c = await person({ pin: '1234' }), other = s.client()
  await other.post('/login', { username: c.username, password: 'pw' })
  await c.put('/me/password', { current: 'pw', password: 'x' })
  assert.equal((await c.get('/status')).data.people.length, 1); assert.equal((await other.get('/status')).data.people.length, 0)
})
test('the drawer asks for the PIN of people who have one', async () => {
  const c = await person({ pin: '1234' })
  assert.equal((await c.post('/shifts/open', { opening: 5000 })).error, 'pin_needed')
  assert.equal((await c.post('/shifts/open', { opening: 5000, pin: '0000' })).error, 'wrong_pin')
  assert.equal((await c.get('/shifts/current')).data, null)
  assert.equal((await c.post('/shifts/open', { opening: 5000, pin: '1234' })).status, 200)
  assert.equal((await c.post('/shifts/close', { counted: 5000 })).error, 'pin_needed')
  assert.equal((await c.post('/shifts/close', { counted: 5000, pin: '1234' })).data.difference, 0)
  for (let i = 0; i < 5; i++) await c.post('/shifts/open', { opening: 0, pin: '0000' })
  assert.equal((await c.post('/shifts/open', { opening: 0, pin: '1234' })).status, 429)
})
test('the drawer works without a PIN for people who have none or switched it off', async () => {
  const none = await person(), off = await person({ pin: '1234', pin_drawer: 0 })
  for (const c of [none, off]) { assert.equal((await c.post('/shifts/open', { opening: 0 })).status, 200); assert.equal((await c.post('/shifts/close', { counted: 0 })).status, 200) }
})
test('guessing one name from many addresses is stopped, but not on that person\'s own device', async () => {
  const live = await startShop({ env: { NODE_ENV: 'production', SETUP_CODE: 'c' } })
  try {
    const from = (ip, body, cookie = '') => fetch(live.base + '/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, cookie }, body: JSON.stringify(body) })
    const good = await from('9.9.9.9', { username: 'owner', password: 'test-pass-1' }), device = good.headers.getSetCookie().map(c => c.split(';')[0]).find(c => c.startsWith('hh_device'))
    let last; for (let i = 0; i < 62; i++) last = await from(`1.1.1.${i}`, { username: 'owner', password: 'x' })
    assert.equal(last.status, 429)
    assert.equal((await from('9.9.9.9', { username: 'owner', password: 'test-pass-1' }, device)).status, 200)
  } finally { await live.stop() }
})
test('a shop from before PINs keeps its people and their passwords', async () => {
  const old = await startShop()
  try {
    await old.db.q('DROP TABLE device_users'); await old.db.q('ALTER TABLE users DROP COLUMN pin_hash, DROP COLUMN pin_drawer')
    for (let i = 0; i < 2; i++) await (await createDb({ ...old.conn })).end()
    const c = old.client(), r = await c.post('/login', { username: 'owner', password: 'test-pass-1' })
    assert.equal(r.status, 200); assert.equal(r.data.has_pin, false); assert.equal(r.data.pin_drawer, true)
  } finally { await old.stop() }
})
test('a forgotten owner password is replaced from the server, and only an owner\'s', async () => {
  const own = await startShop({ env: {} })
  try {
    const c = await own.cashier(), auth = authModule(own.db, {})
    assert.deepEqual(await auth.owners(), ['owner'])
    await assert.rejects(auth.resetOwner('cashier', 'new'), { code: 'not_found' })
    await assert.rejects(auth.resetOwner('owner', ''), { code: 'short_password' })
    await auth.resetOwner('Owner', 'new')
    assert.equal((await own.owner.get('/me')).status, 401); assert.equal((await c.get('/me')).status, 200)
    assert.equal((await own.client().post('/login', { username: 'owner', password: 'test-pass-1' })).status, 401)
    assert.equal((await own.client().post('/login', { username: 'owner', password: 'new' })).status, 200)
  } finally { await own.stop() }
})
test('giving someone a PIN puts their name on that device only', async () => {
  const boss = s.client(); await boss.post('/login', { username: 'owner', password: 'test-pass-1' })
  const names = async c => (await c.get('/status')).data.people.map(p => p.name)
  const made = await boss.post('/users', { name: 'Shown', username: 'shown', password: 'pw', pin: '1234', role: 'cashier' })
  await boss.post('/users', { name: 'Later', username: 'later', password: 'pw', role: 'cashier' })
  assert.deepEqual(await names(boss), ['Shown'])
  const later = (await boss.get('/users')).data.find(u => u.username === 'later')
  await boss.put(`/users/${later.id}`, { ...later, pin: '5678' })
  assert.deepEqual(await names(boss), ['Later', 'Shown']); assert.deepEqual(await names(s.client()), [])
  await boss.post('/logout')
  assert.equal((await boss.post('/login/pin', { user_id: made.data.id, pin: '1234' })).status, 200)
})
