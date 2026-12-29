import ExcelJS from 'exceljs'
import { Refuse } from './check.js'
const COLS = ['barcode', 'name_ar', 'name_en', 'category', 'price', 'cost', 'stock_qty', 'low_stock_threshold']
const plain = v => v == null ? '' : typeof v === 'object' ? (v.result ?? v.text ?? v.richText?.map(t => t.text).join('') ?? '') : v

export async function exportProducts(db, { cost = true } = {}) {
  const cols = COLS.filter(c => cost || c !== 'cost')
  const rows = await db.q('SELECT p.*, COALESCE(c.name_ar, "") category FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.active = 1 ORDER BY p.id')
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('Products')
  ws.addRow(cols)
  for (const p of rows) ws.addRow([p.barcode, p.name_ar, p.name_en, p.category, p.price, ...(cost ? [p.cost] : []), p.stock, p.low_stock])
  ws.getRow(1).font = { bold: true }
  ws.columns.forEach((c, i) => { c.width = i === 1 || i === 2 ? 42 : 18 })
  return Buffer.from(await wb.xlsx.writeBuffer())
}

/** Adds or updates products by barcode. Checks every row before changing anything. */
export async function importProducts(db, buffer, userId, { cost = true } = {}) {
  const wb = new ExcelJS.Workbook()
  try { await wb.xlsx.load(buffer) } catch { throw new Refuse('bad_file') }
  const ws = wb.worksheets[0]
  const head = {}
  ws?.getRow(1).eachCell((c, i) => { head[String(plain(c.value)).trim().toLowerCase()] = i })
  if (!head.barcode || !head.name_ar || !head.price) throw new Refuse('bad_columns')
  const rows = [], bad = [], seen = new Set()
  ws.eachRow((r, n) => {
    if (n === 1) return
    const get = k => head[k] ? plain(r.getCell(head[k]).value) : undefined
    const num = k => { const v = get(k); return v === undefined || v === '' ? undefined : Number(v) }
    const row = { barcode: String(get('barcode')).trim(), name_ar: String(get('name_ar')).trim(), name_en: get('name_en') === undefined ? undefined : String(get('name_en')).trim(), category: String(get('category') ?? '').trim(), price: num('price'), cost: cost ? num('cost') : undefined, stock: num('stock_qty'), low_stock: num('low_stock_threshold') }
    if (!row.barcode && !row.name_ar) return
    // Nothing sells below 250 dinars; a price like 1.5 was typed in thousands.
    if (row.price > 0 && row.price < 10) row.price *= 1000
    const whole = v => v === undefined || Number.isInteger(v)
    if (!row.barcode || !row.name_ar || !(row.price >= 0) || ![row.price, row.cost, row.stock, row.low_stock].every(whole) || row.cost < 0 || seen.has(row.barcode)) bad.push(n)
    seen.add(row.barcode); rows.push(row)
  })
  if (bad.length) throw Object.assign(new Refuse('bad_rows'), { detail: bad.slice(0, 20).join(', ') })
  return db.tx(async t => {
    const cats = new Map((await t.q('SELECT id, name_ar FROM categories')).map(c => [c.name_ar, c.id]))
    const have = new Map((await t.q('SELECT * FROM products FOR UPDATE')).map(p => [p.barcode, p]))
    const now = new Date(); let added = 0, updated = 0
    for (const r of rows) {
      if (r.category && !cats.has(r.category)) cats.set(r.category, await t.insert('categories', { name_ar: r.category }))
      const fields = { name_ar: r.name_ar, price: r.price }
      if (r.category) fields.category_id = cats.get(r.category)
      for (const k of ['name_en', 'cost', 'low_stock']) if (r[k] !== undefined) fields[k] = r[k]
      const old = have.get(r.barcode)
      let id = old?.id
      if (old) { await t.q('UPDATE products SET ?, active = 1 WHERE id = ?', [fields, id]); updated++ }
      else { id = await t.insert('products', { ...fields, barcode: r.barcode, created_at: now }); added++ }
      const diff = r.stock === undefined ? 0 : r.stock - (old?.stock ?? 0)
      if (diff) {
        await t.q('UPDATE products SET stock = stock + ? WHERE id = ?', [diff, id])
        await t.insert('stock_moves', { product_id: id, qty: diff, kind: 'import', user_id: userId, created_at: now })
      }
    }
    return { added, updated }
  })
}
