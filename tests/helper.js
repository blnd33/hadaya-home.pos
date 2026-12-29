import { createDb } from '../server/db.js'
import { createApp } from '../server/app.js'
import mysql from 'mysql2/promise'
const conn = { socketPath: process.env.TEST_DB_SOCKET || undefined, host: '127.0.0.1', port: Number(process.env.TEST_DB_PORT || 3399), user: process.env.TEST_DB_USER || 'root', password: process.env.TEST_DB_PASSWORD || '' }

/** Starts the real server on a throwaway database. */
export async function startShop({ seedFile = null, env = {} } = {}) {
  const name = `hadaya_test_${process.pid}_${Date.now()}`
  const root = await mysql.createConnection(conn)
  await root.query(`CREATE DATABASE ${name} CHARACTER SET utf8mb4`)
  const db = await createDb({ ...conn, database: name }, { seedFile })
  const server = createApp(db, env).listen(0)
  await new Promise(r => server.once('listening', r))
  const base = `http://127.0.0.1:${server.address().port}/api`
  const client = () => {
    const jar = new Map()
    const call = async (method, url, body) => {
      const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json', cookie: [...jar].map(c => c.join('=')).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) })
      for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); if (v) jar.set(k, v); else jar.delete(k) }
      const text = await r.text()
      let data; try { data = JSON.parse(text) } catch { data = text }
      return { status: r.status, data, error: data?.error }
    }
    return { get: u => call('GET', u), post: (u, b = {}) => call('POST', u, b), put: (u, b = {}) => call('PUT', u, b), del: u => call('DELETE', u) }
  }
  const owner = client()
  await owner.post('/setup', { name: 'Owner', username: 'owner', password: 'test-pass-1', code: env.SETUP_CODE })
  return {
    db, base, client, owner, conn: { ...conn, database: name },
    async cashier() {
      await owner.post('/users', { name: 'Cashier', username: 'cashier', password: 'test-pass-2', role: 'cashier' })
      const c = client(); await c.post('/login', { username: 'cashier', password: 'test-pass-2' }); return c
    },
    async product(over = {}) {
      const r = await owner.post('/products', { name_ar: 'منتج', price: 10000, cost: 4000, stock: 10, low_stock: 2, ...over })
      if (r.status !== 200) throw new Error(JSON.stringify(r)); return r.data
    },
    stockOf: async id => (await owner.get('/catalog')).data.products.find(p => p.id === id).stock,
    async stop() { server.closeAllConnections(); server.close(); await db.end(); await root.query(`DROP DATABASE ${name}`); await root.end() }
  }
}
export const sale = (lines, over = {}) => {
  const total = lines.reduce((s, l) => s + l.qty * l.price - (l.discount || 0), 0)
  return { uuid: crypto.randomUUID(), lines, payments: { cash: total, card: 0, credit: 0 }, tendered: total, ...over }
}
