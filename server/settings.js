import { int, text, oneOf } from './check.js'
export const DEFAULTS = {
  shop_name_ar: 'هدايا هوم', shop_name_en: 'Hadaya Home', phone: '', address: '', receipt_footer: 'شكراً لتسوقكم معنا',
  receipt_width: 80, auto_print: true, label_width: 40, label_height: 25, label_shift_x: 0, label_shift_y: 0,
  cashier_max_discount: 10, cashier_refund: false
}
export async function readSettings(db) {
  const out = { ...DEFAULTS }
  for (const r of await db.q('SELECT * FROM settings')) if (r.k in DEFAULTS) out[r.k] = JSON.parse(r.v)
  return out
}
export async function writeSettings(db, b) {
  const clean = {}
  for (const [k, d] of Object.entries(DEFAULTS)) {
    if (b[k] === undefined) continue
    clean[k] = typeof d === 'boolean' ? !!b[k]
      : k === 'receipt_width' ? oneOf(Number(b[k]), [58, 80], k)
      : k.startsWith('label_shift') ? int(b[k], k, { min: -10, max: 10 })
      : k.startsWith('label_') ? int(b[k], k, { min: 15, max: 110 })
      : k === 'cashier_max_discount' ? int(b[k], k, { max: 100 }) : text(b[k], k)
  }
  for (const [k, v] of Object.entries(clean)) await db.q('REPLACE INTO settings (k, v) VALUES (?, ?)', [k, JSON.stringify(v)])
  return readSettings(db)
}
