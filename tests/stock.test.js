import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startShop, sale } from './helper.js'
import { localDay } from '../server/time.js'
import { exportProducts, importProducts } from '../server/excel.js'
let s; before(async () => { s = await startShop({ seedFile: 'data/hadaya_products.xlsx' }) }); after(() => s.stop())

test('all shop products are loaded with their barcodes, categories and stock', async () => {
  const { products, categories } = (await s.owner.get('/catalog')).data
  assert.equal(products.length, 411); assert.equal(categories.length, 25)
  const p = products.find(x => x.barcode === '2000000004')
  assert.equal(p.price, 10000); assert.equal(p.stock, 68); assert.equal(p.name_ar, 'مقدمة فضي مع وردة حجم صغير')
})
test('the two lavender prices typed as 1.5 become 1500', async () => {
  const { products } = (await s.owner.get('/catalog')).data
  assert.deepEqual(products.filter(p => ['2000000338', '2000000339'].includes(p.barcode)).map(p => p.price), [1500, 1500])
})
test('a new product gets the next free barcode', async () => {
  assert.equal((await s.product()).barcode, '2000000441')
})
test('two products cannot share a barcode', async () => {
  assert.equal((await s.owner.post('/products', { name_ar: 'x', price: 1, barcode: '2000000004' })).error, 'barcode_taken')
})
test('receiving goods raises stock and averages the cost', async () => {
  const p = await s.product({ stock: 10, cost: 4000 })
  await s.owner.post('/purchases', { items: [{ product_id: p.id, qty: 10, cost: 6000 }] })
  const q = (await s.owner.get('/catalog')).data.products.find(x => x.id === p.id)
  assert.equal(q.stock, 20); assert.equal(q.cost, 5000)
})
test('first known cost replaces an unknown one', async () => {
  const p = await s.product({ stock: 10, cost: 0 })
  await s.owner.post('/purchases', { items: [{ product_id: p.id, qty: 5, cost: 6000 }] })
  assert.equal((await s.owner.get('/catalog')).data.products.find(x => x.id === p.id).cost, 6000)
})
test('a stock count sets the number and is written in the history', async () => {
  const p = await s.product({ stock: 10 })
  await s.owner.post('/stock/adjust', { product_id: p.id, mode: 'set', qty: 7, note: 'broken' })
  assert.equal(await s.stockOf(p.id), 7)
  const m = (await s.owner.get(`/stock/moves?product_id=${p.id}`)).data
  assert.equal(m[0].qty, -3); assert.equal(m.reduce((a, x) => a + x.qty, 0), 7)
})
test('editing a product does not overwrite stock sold meanwhile', async () => {
  const p = await s.product({ stock: 10 })
  await s.owner.post('/sales', sale([{ product_id: p.id, qty: 1, price: p.price }]))
  await s.owner.put(`/products/${p.id}`, { ...p, name_en: 'Vase' })
  assert.equal(await s.stockOf(p.id), 9)
})
test('the report subtracts refunds, cost and expenses', async () => {
  const day = localDay(new Date(Date.now()))
  const before = (await s.owner.get(`/reports?from=${day}&to=${day}`)).data.summary
  const p = await s.product({ price: 10000, cost: 4000 })
  const made = await s.owner.post('/sales', sale([{ product_id: p.id, qty: 3, price: 10000 }]))
  const it = (await s.owner.get(`/sales/${made.data.id}`)).data.items[0]
  await s.owner.post(`/sales/${made.data.id}/refund`, { uuid: crypto.randomUUID(), method: 'cash', items: [{ sale_item_id: it.id, qty: 1, restock: true }] })
  await s.owner.post('/expenses', { amount: 2000, category: 'Rent' })
  const r = (await s.owner.get(`/reports?from=${day}&to=${day}`)).data
  assert.equal(r.summary.net - before.net, 20000)
  assert.equal(r.summary.cost - before.cost, 8000)
  assert.equal(r.summary.profit - before.profit, 10000)
  assert.equal(r.days.reduce((a, d) => a + d.net, 0), r.summary.net)
})
test('a sale just after midnight in Baghdad belongs to the new day', () => {
  assert.equal(localDay(new Date('2026-12-28T21:30:00Z')), '2026-12-29')
})
test('an exported product file imports back without changing anything', async () => {
  const before = (await s.owner.get('/catalog')).data.products
  const r = await importProducts(s.db, await exportProducts(s.db), 1)
  assert.equal(r.added, 0); assert.equal(r.updated, before.length)
  assert.deepEqual((await s.owner.get('/catalog')).data.products, before)
})
