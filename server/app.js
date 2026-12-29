import express from 'express'
import path from 'node:path'
import { existsSync } from 'node:fs'
import { Refuse, int, text, oneOf } from './check.js'
import { authModule } from './auth.js'
import { createSale, getSale, listSales, refundSale, openShift, BALANCE_SQL } from './sales.js'
import { adjustStock, receivePurchase, moveStock } from './stock.js'
import { currentShift, startShift, closeShift, listShifts } from './shifts.js'
import { readSettings, writeSettings } from './settings.js'
import { exportProducts, importProducts } from './excel.js'
import { report } from './reports.js'
import { dayRange, localDay } from './time.js'

export function createApp(db, env = process.env) {
  const app = express(), auth = authModule(db, env)
  app.disable('x-powered-by')
  if (env.NODE_ENV === 'production') app.set('trust proxy', 1)
  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin', 'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; frame-ancestors 'none'" })
    if (env.NODE_ENV === 'production') res.set('Strict-Transport-Security', 'max-age=31536000')
    next()
  })
  const api = express.Router()
  app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next() }, express.json({ limit: '1mb' }), (req, res, next) => { req.body ??= {}; next() }, api)

  const send = fn => async (req, res) => res.json(await fn(req, res))
  const need = role => async (req, res, next) => {
    req.user = await auth.user(req)
    if (!req.user) throw new Refuse('signed_out', 401)
    if (role === 'admin' && req.user.role !== 'admin') throw new Refuse('owner_only', 403)
    next()
  }
  const any = need(), admin = need('admin')
  const isAdmin = req => req.user.role === 'admin'
  const rid = req => int(req.params.id, 'id', { min: 1 })

  api.get('/status', send(() => auth.status()))
  api.post('/setup', send((req, res) => auth.setup(req, res)))
  api.post('/login', send((req, res) => auth.login(req, res)))
  api.post('/logout', send((req, res) => auth.logout(req, res)))
  api.get('/me', any, send(async req => req.user))
  api.get('/users', admin, send(() => auth.listUsers()))
  api.post('/users', admin, send(req => auth.saveUser(null, req.body)))
  api.put('/users/:id', admin, send(req => auth.saveUser(rid(req), req.body)))

  const customers = () => db.q(`SELECT c.*, ${BALANCE_SQL} balance FROM customers c WHERE c.active = 1 ORDER BY c.name`)
  api.get('/catalog', any, send(async req => {
    const [products, categories, people, suppliers, settings, shift] = await Promise.all([
      db.q('SELECT id, barcode, name_ar, name_en, category_id, price, cost, stock, low_stock, image_ver FROM products WHERE active = 1 ORDER BY id DESC'),
      db.q('SELECT id, name_ar, name_en FROM categories WHERE active = 1 ORDER BY id'), customers(),
      db.q('SELECT id, name, phone FROM suppliers WHERE active = 1 ORDER BY name'), readSettings(db), currentShift(db, req.user)])
    if (!isAdmin(req)) products.forEach(p => { delete p.cost })
    return { user: req.user, products, categories, customers: people, suppliers, settings, shift, at: new Date() }
  }))

  // Products
  const productFields = b => ({ name_ar: text(b.name_ar, 'name', { required: true }), name_en: text(b.name_en, 'name'), category_id: b.category_id ? int(b.category_id, 'category') : null, price: int(b.price, 'price'), cost: int(b.cost ?? 0, 'cost'), low_stock: int(b.low_stock ?? 0, 'low_stock') })
  const barcodeOf = v => { const s = text(v, 'barcode', { max: 40 }); if (s && !/^[\x21-\x7e]+$/.test(s)) throw new Refuse('bad_barcode'); return s }
  const dup = e => { throw e.code === 'ER_DUP_ENTRY' ? new Refuse('barcode_taken') : e }
  api.post('/products', admin, send(req => db.tx(async t => {
    let barcode = barcodeOf(req.body.barcode)
    if (!barcode) {
      const last = await t.one("SELECT barcode FROM products WHERE barcode REGEXP '^2[0-9]{9}$' ORDER BY barcode DESC LIMIT 1 FOR UPDATE")
      barcode = String(Number(last?.barcode || 2000000000) + 1)
    }
    const row = { ...productFields(req.body), barcode, created_at: new Date() }, stock = int(req.body.stock ?? 0, 'qty', { max: 1e6 })
    const id = await t.insert('products', row)
    await moveStock(t, { product_id: id, qty: stock, kind: 'adjust', user_id: req.user.id })
    return { id, ...row, stock, image_ver: 0 }
  }).catch(dup)))
  api.put('/products/:id', admin, send(async req => {
    const row = productFields(req.body), barcode = barcodeOf(req.body.barcode)
    if (barcode) row.barcode = barcode
    await db.q('UPDATE products SET ? WHERE id = ?', [row, rid(req)]).catch(dup)
    return { id: rid(req), ...row }
  }))
  api.delete('/products/:id', admin, send(async req => { await db.q('UPDATE products SET active = 0 WHERE id = ?', [rid(req)]); return { ok: true } }))
  api.put('/products/:id/image', admin, express.raw({ type: ['image/webp', 'image/jpeg', 'image/png'], limit: '600kb' }), send(async req => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new Refuse('bad_file')
    await db.q('REPLACE INTO product_images (product_id, mime, data) VALUES (?, ?, ?)', [rid(req), req.headers['content-type'].split(';')[0], req.body])
    await db.q('UPDATE products SET image_ver = image_ver + 1 WHERE id = ?', [rid(req)])
    return { ok: true }
  }))
  api.get('/products/:id/image', any, async (req, res) => {
    const img = await db.one('SELECT * FROM product_images WHERE product_id = ?', [rid(req)])
    if (!img) throw new Refuse('not_found', 404)
    res.set('Cache-Control', 'private, max-age=31536000, immutable').type(img.mime).send(img.data)
  })
  api.get('/export/products.xlsx', admin, async (req, res) => res.attachment(`hadaya-products-${localDay(new Date())}.xlsx`).send(await exportProducts(db)))
  api.post('/import/products', admin, express.raw({ type: 'application/octet-stream', limit: '15mb' }), send(req => { if (!Buffer.isBuffer(req.body)) throw new Refuse('bad_file'); return importProducts(db, req.body, req.user.id) }))

  // Simple lists
  const list = (url, table, fields, addRole, returnsBalance) => {
    api.post(url, addRole, send(async req => { const row = fields(req.body); return { id: await db.insert(table, row), ...row, ...(returnsBalance && { balance: 0 }) } }))
    api.put(`${url}/:id`, admin, send(async req => { const row = fields(req.body); await db.q(`UPDATE ${table} SET ? WHERE id = ?`, [row, rid(req)]); return { id: rid(req), ...row } }))
    api.delete(`${url}/:id`, admin, send(async req => { await db.q(`UPDATE ${table} SET active = 0 WHERE id = ?`, [rid(req)]); return { ok: true } }))
  }
  list('/categories', 'categories', b => ({ name_ar: text(b.name_ar, 'name', { required: true, max: 120 }), name_en: text(b.name_en, 'name', { max: 120 }) }), admin)
  list('/suppliers', 'suppliers', b => ({ name: text(b.name, 'name', { required: true, max: 120 }), phone: text(b.phone, 'phone', { max: 40 }) }), admin)
  list('/customers', 'customers', b => ({ name: text(b.name, 'name', { required: true, max: 120 }), phone: text(b.phone, 'phone', { max: 40 }), note: text(b.note, 'note', { max: 300 }) }), any, true)
  api.get('/customers', any, send(customers))
  api.post('/customers/:id/pay', any, send(async req => {
    const shift = await openShift(db, req.user.id)
    return { id: await db.insert('customer_payments', { customer_id: rid(req), amount: int(req.body.amount, 'amount', { min: 1 }), method: oneOf(req.body.method, ['cash', 'card'], 'method'), user_id: req.user.id, shift_id: shift?.id ?? null, created_at: new Date() }) }
  }))
  api.get('/customers/:id/ledger', any, send(req => db.q(`SELECT * FROM (
    SELECT 'sale' kind, id ref, credit amount, created_at FROM sales WHERE customer_id = ? AND credit > 0
    UNION ALL SELECT 'payment', id, -amount, created_at FROM customer_payments WHERE customer_id = ?
    UNION ALL SELECT 'refund', r.sale_id, -r.total, r.created_at FROM refunds r JOIN sales s ON s.id = r.sale_id WHERE s.customer_id = ? AND r.method = 'credit') x ORDER BY created_at DESC LIMIT 300`, [rid(req), rid(req), rid(req)])))

  // Selling
  api.post('/sales', any, send(req => createSale(db, req.user, req.body)))
  api.get('/sales', any, send(req => listSales(db, dayRange(req.query.from, req.query.to), req.query.q)))
  api.get('/sales/:id', any, send(req => getSale(db, rid(req), isAdmin(req))))
  api.post('/sales/:id/refund', any, send(async req => {
    if (!isAdmin(req) && !(await readSettings(db)).cashier_refund) throw new Refuse('owner_only', 403)
    return refundSale(db, req.user, rid(req), req.body)
  }))
  api.get('/shifts/current', any, send(req => currentShift(db, req.user)))
  api.post('/shifts/open', any, send(req => startShift(db, req.user, req.body)))
  api.post('/shifts/close', any, send(req => closeShift(db, req.user, req.body)))
  api.get('/shifts', admin, send(() => listShifts(db)))

  // Stock and money out
  api.post('/stock/adjust', admin, send(req => adjustStock(db, req.user, req.body)))
  api.get('/stock/moves', admin, send(req => db.q('SELECT m.*, u.name user FROM stock_moves m LEFT JOIN users u ON u.id = m.user_id WHERE product_id = ? ORDER BY m.id DESC LIMIT 200', [int(req.query.product_id, 'product')])))
  api.post('/purchases', admin, send(req => receivePurchase(db, req.user, req.body)))
  api.get('/purchases', admin, send(() => db.q('SELECT p.*, s.name supplier, (SELECT SUM(qty) FROM purchase_items WHERE purchase_id = p.id) pieces FROM purchases p LEFT JOIN suppliers s ON s.id = p.supplier_id ORDER BY p.id DESC LIMIT 200')))
  api.post('/expenses', any, send(async req => {
    const b = req.body, shift = b.from_drawer || !isAdmin(req) ? await openShift(db, req.user.id) : null
    if ((b.from_drawer || !isAdmin(req)) && !shift) throw new Refuse('no_shift')
    return { id: await db.insert('expenses', { amount: int(b.amount, 'amount', { min: 1 }), category: text(b.category, 'category', { required: true, max: 80 }), note: text(b.note, 'note', { max: 300 }), user_id: req.user.id, shift_id: shift?.id ?? null, created_at: new Date() }) }
  }))
  api.get('/expenses', any, send(req => {
    const [a, z] = dayRange(req.query.from, req.query.to)
    return db.q('SELECT e.*, u.name user FROM expenses e JOIN users u ON u.id = e.user_id WHERE e.created_at >= ? AND e.created_at < ? AND (? OR e.user_id = ?) ORDER BY e.id DESC', [a, z, isAdmin(req) ? 1 : 0, req.user.id])
  }))
  api.get('/reports', admin, send(req => report(db, req.query.from, req.query.to)))
  api.put('/settings', admin, send(req => writeSettings(db, req.body)))
  api.use((req, res) => res.status(404).json({ error: 'not_found' }))

  const dist = path.resolve(import.meta.dirname, '../dist')
  if (existsSync(dist)) {
    app.use(express.static(dist, { setHeaders: (res, f) => res.set('Cache-Control', /[\\/]assets[\\/]/.test(f) ? 'public, max-age=31536000, immutable' : 'no-cache') }))
    app.get('/{*splat}', (req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(dist, 'index.html')))
  }
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err)
    if (err instanceof Refuse) return res.status(err.status).json({ error: err.code, detail: err.detail })
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'bad_request' })
    if (/^ER_NO_REFERENCED_ROW/.test(err.code || '')) return res.status(400).json({ error: 'not_found' })
    console.error(err)
    res.status(500).json({ error: 'server_error' })
  })
  return app
}
