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
import { report, dashboard, salesSummary } from './reports.js'
import { makeCan } from '../shared/permissions.js'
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
  /** Signed in, and allowed to do at least one of these. */
  const need = (...names) => async (req, res, next) => {
    req.user = await auth.user(req)
    if (!req.user) throw new Refuse('signed_out', 401)
    req.can = makeCan(req.user)
    if (names.length && !req.can(...names)) throw new Refuse('not_allowed', 403)
    next()
  }
  const any = need()
  const own = req => req.can('sales.all') ? null : req.user.id
  const rid = req => int(req.params.id, 'id', { min: 1 })

  api.get('/status', send(req => auth.status(req)))
  api.post('/setup', send((req, res) => auth.setup(req, res)))
  api.post('/login', send((req, res) => auth.login(req, res)))
  api.post('/login/pin', send((req, res) => auth.loginPin(req, res)))
  api.post('/logout', send((req, res) => auth.logout(req, res)))
  api.get('/me', any, send(async req => req.user))
  api.put('/me/password', any, send(req => auth.changePassword(req)))
  api.put('/me/pin', any, send((req, res) => auth.changePin(req, res)))
  api.get('/users', need('users.view'), send(req => auth.listUsers({ sales: req.can('sales.all') })))
  api.post('/users', need('users.add'), send((req, res) => auth.saveUser(req, res, null)))
  api.put('/users/:id', need('users.edit'), send((req, res) => auth.saveUser(req, res, rid(req))))

  const customers = () => db.q(`SELECT c.*, ${BALANCE_SQL} balance FROM customers c WHERE c.active = 1 ORDER BY c.name`)
  api.get('/catalog', any, send(async req => {
    const [products, categories, people, suppliers, settings, shift] = await Promise.all([
      db.q('SELECT id, barcode, name_ar, name_en, category_id, price, cost, stock, low_stock, image_ver FROM products WHERE active = 1 ORDER BY id DESC'),
      db.q('SELECT id, name_ar, name_en FROM categories WHERE active = 1 ORDER BY id'), req.can('customers.view', 'sell.debt') ? customers() : [],
      req.can('suppliers.view', 'stock.receive') ? db.q('SELECT id, name, phone FROM suppliers WHERE active = 1 ORDER BY name') : [], readSettings(db), currentShift(db, req.user)])
    if (!req.can('products.cost')) products.forEach(p => { delete p.cost })
    if (!req.can('customers.view')) people.forEach(c => { delete c.note })
    return { user: req.user, products, categories, customers: people, suppliers, settings, shift, at: new Date() }
  }))

  // Products
  const productFields = (b, can) => ({ name_ar: text(b.name_ar, 'name', { required: true }), name_en: text(b.name_en, 'name'), category_id: b.category_id ? int(b.category_id, 'category') : null, price: int(b.price, 'price'), ...(can('products.cost') && { cost: int(b.cost ?? 0, 'cost') }), low_stock: int(b.low_stock ?? 0, 'low_stock') })
  const barcodeOf = v => { const s = text(v, 'barcode', { max: 40 }); if (s && !/^[\x21-\x7e]+$/.test(s)) throw new Refuse('bad_barcode'); return s }
  const dup = e => { throw e.code === 'ER_DUP_ENTRY' ? new Refuse('barcode_taken') : e }
  api.post('/products', need('products.add'), send(req => db.tx(async t => {
    let barcode = barcodeOf(req.body.barcode)
    if (!barcode) {
      const last = await t.one("SELECT barcode FROM products WHERE barcode REGEXP '^2[0-9]{9}$' ORDER BY barcode DESC LIMIT 1 FOR UPDATE")
      barcode = String(Number(last?.barcode || 2000000000) + 1)
    }
    const row = { ...productFields(req.body, req.can), barcode, created_at: new Date() }, stock = int(req.body.stock ?? 0, 'qty', { max: 1e6 })
    const id = await t.insert('products', row)
    await moveStock(t, { product_id: id, qty: stock, kind: 'adjust', user_id: req.user.id })
    return { id, ...row, stock, image_ver: 0 }
  }).catch(dup)))
  api.put('/products/:id', need('products.edit'), send(async req => {
    const row = productFields(req.body, req.can), barcode = barcodeOf(req.body.barcode)
    if (barcode) row.barcode = barcode
    await db.q('UPDATE products SET ? WHERE id = ?', [row, rid(req)]).catch(dup)
    return { id: rid(req), ...row }
  }))
  api.delete('/products/:id', need('products.delete'), send(async req => { await db.q('UPDATE products SET active = 0 WHERE id = ?', [rid(req)]); return { ok: true } }))
  api.put('/products/:id/image', need('products.add', 'products.edit'), express.raw({ type: ['image/webp', 'image/jpeg', 'image/png'], limit: '600kb' }), send(async req => {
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
  api.get('/export/products.xlsx', need('products.excel'), async (req, res) => res.attachment(`hadaya-products-${localDay(new Date())}.xlsx`).send(await exportProducts(db, { cost: req.can('products.cost') })))
  api.post('/import/products', need('products.excel'), express.raw({ type: 'application/octet-stream', limit: '15mb' }), send(req => { if (!Buffer.isBuffer(req.body)) throw new Refuse('bad_file'); return importProducts(db, req.body, req.user.id, { cost: req.can('products.cost') }) }))

  // Simple lists
  const list = (url, table, fields, page, { returnsBalance, remove } = {}) => {
    api.post(url, need(page + '.add'), send(async req => { const row = fields(req.body); return { id: await db.insert(table, row), ...row, ...(returnsBalance && { balance: 0 }) } }))
    api.put(`${url}/:id`, need(page + '.edit'), send(async req => { const row = fields(req.body); await db.q(`UPDATE ${table} SET ? WHERE id = ?`, [row, rid(req)]); return { id: rid(req), ...row } }))
    api.delete(`${url}/:id`, need(page + '.delete'), send(async req => { await (remove || (id => db.q(`UPDATE ${table} SET active = 0 WHERE id = ?`, [id])))(rid(req)); return { ok: true } }))
  }
  list('/categories', 'categories', b => ({ name_ar: text(b.name_ar, 'name', { required: true, max: 120 }), name_en: text(b.name_en, 'name', { max: 120 }) }), 'products')
  list('/suppliers', 'suppliers', b => ({ name: text(b.name, 'name', { required: true, max: 120 }), phone: text(b.phone, 'phone', { max: 40 }) }), 'suppliers')
  api.get('/suppliers', need('suppliers.view'), send(async req => {
    const rows = await db.q('SELECT s.id, s.name, s.phone, COUNT(p.id) deliveries, COALESCE(SUM(p.total), 0) total, MAX(p.created_at) last FROM suppliers s LEFT JOIN purchases p ON p.supplier_id = s.id WHERE s.active = 1 GROUP BY s.id ORDER BY s.name')
    if (!req.can('products.cost')) rows.forEach(r => { delete r.total })
    return rows
  }))
  // Deleting someone who still owes would hide the debt.
  const removeCustomer = id => db.tx(async t => {
    await t.one('SELECT id FROM customers WHERE id = ? FOR UPDATE', [id])
    if ((await t.one(`SELECT ${BALANCE_SQL} balance FROM customers c WHERE c.id = ?`, [id]))?.balance > 0) throw new Refuse('customer_owes')
    await t.q('UPDATE customers SET active = 0 WHERE id = ?', [id])
  })
  list('/customers', 'customers', b => ({ name: text(b.name, 'name', { required: true, max: 120 }), phone: text(b.phone, 'phone', { max: 40 }), note: text(b.note, 'note', { max: 300 }) }), 'customers', { returnsBalance: true, remove: removeCustomer })
  api.get('/customers', need('customers.view'), send(customers))
  api.post('/customers/:id/pay', need('customers.pay'), send(async req => {
    const shift = await openShift(db, req.user.id)
    return { id: await db.insert('customer_payments', { customer_id: rid(req), amount: int(req.body.amount, 'amount', { min: 1 }), method: oneOf(req.body.method, ['cash', 'card'], 'method'), user_id: req.user.id, shift_id: shift?.id ?? null, created_at: new Date() }) }
  }))
  api.get('/customers/:id/ledger', need('customers.view'), send(req => db.q(`SELECT * FROM (
    SELECT 'sale' kind, id ref, credit amount, created_at FROM sales WHERE customer_id = ? AND credit > 0
    UNION ALL SELECT 'payment', id, -amount, created_at FROM customer_payments WHERE customer_id = ?
    UNION ALL SELECT 'refund', r.sale_id, -r.total, r.created_at FROM refunds r JOIN sales s ON s.id = r.sale_id WHERE s.customer_id = ? AND r.method = 'credit') x ORDER BY created_at DESC LIMIT 300`, [rid(req), rid(req), rid(req)])))

  // Selling
  api.post('/sales', need('sell.view'), send(req => createSale(db, req.user, req.body)))
  api.get('/sales', need('sales.view'), send(req => listSales(db, dayRange(req.query.from, req.query.to), req.query.q, own(req))))
  api.get('/sales/summary', need('sales.view'), send(req => salesSummary(db, dayRange(req.query.from, req.query.to), own(req))))
  api.get('/sales/:id', need('sales.view'), send(req => getSale(db, rid(req), { showCost: req.can('products.cost'), own: own(req) })))
  api.post('/sales/:id/refund', need('sales.refund'), send(req => refundSale(db, req.user, rid(req), req.body)))
  api.get('/shifts/current', need('drawer.view'), send(req => currentShift(db, req.user)))
  api.post('/shifts/open', need('drawer.view'), send(async req => { await auth.drawerPin(req); return startShift(db, req.user, req.body) }))
  api.post('/shifts/close', need('drawer.view'), send(async req => { await auth.drawerPin(req); return closeShift(db, req.user, req.body) }))
  api.get('/shifts', need('drawer.all'), send(() => listShifts(db)))

  // Stock and money out
  api.post('/stock/adjust', need('stock.count'), send(req => adjustStock(db, req.user, req.body)))
  api.get('/stock/moves', need('stock.view'), send(req => db.q('SELECT m.*, u.name user FROM stock_moves m LEFT JOIN users u ON u.id = m.user_id WHERE product_id = ? ORDER BY m.id DESC LIMIT 200', [int(req.query.product_id, 'product')])))
  api.post('/purchases', need('stock.receive'), send(req => receivePurchase(db, req.user, req.body)))
  api.get('/purchases', need('stock.receive'), send(async req => {
    const rows = await db.q('SELECT p.*, s.name supplier, (SELECT SUM(qty) FROM purchase_items WHERE purchase_id = p.id) pieces FROM purchases p LEFT JOIN suppliers s ON s.id = p.supplier_id ORDER BY p.id DESC LIMIT 200')
    if (!req.can('products.cost')) rows.forEach(r => { delete r.total })
    return rows
  }))
  api.post('/expenses', need('expenses.add'), send(async req => {
    const b = req.body, drawer = b.from_drawer || !req.can('expenses.all'), shift = drawer ? await openShift(db, req.user.id) : null
    if (drawer && !shift) throw new Refuse('no_shift')
    return { id: await db.insert('expenses', { amount: int(b.amount, 'amount', { min: 1 }), category: text(b.category, 'category', { required: true, max: 80 }), note: text(b.note, 'note', { max: 300 }), user_id: req.user.id, shift_id: shift?.id ?? null, created_at: new Date() }) }
  }))
  api.get('/expenses', need('expenses.view'), send(req => {
    const [a, z] = dayRange(req.query.from, req.query.to)
    return db.q('SELECT e.*, u.name user FROM expenses e JOIN users u ON u.id = e.user_id WHERE e.created_at >= ? AND e.created_at < ? AND (? OR e.user_id = ?) ORDER BY e.id DESC', [a, z, req.can('expenses.all') ? 1 : 0, req.user.id])
  }))
  api.get('/dashboard', need('dashboard.view'), send(req => dashboard(db, req.user, req.query.from, req.query.to)))
  api.get('/reports', need('reports.view'), send(req => report(db, req.query.from, req.query.to, req.can)))
  api.put('/settings', need('settings.view'), send(req => writeSettings(db, req.body)))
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
