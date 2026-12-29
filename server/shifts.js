import { Refuse, int } from './check.js'
import { openShift } from './sales.js'
const sum = async (db, sql, id) => (await db.one(sql, [id])).n

/** Cash that should be in the drawer, with the parts that make it up. */
export async function drawer(db, shift) {
  const [sales, paid, refunds, expenses, card] = await Promise.all([
    sum(db, 'SELECT COALESCE(SUM(cash), 0) n FROM sales WHERE shift_id = ?', shift.id),
    sum(db, "SELECT COALESCE(SUM(amount), 0) n FROM customer_payments WHERE method = 'cash' AND shift_id = ?", shift.id),
    sum(db, "SELECT COALESCE(SUM(total), 0) n FROM refunds WHERE method = 'cash' AND shift_id = ?", shift.id),
    sum(db, 'SELECT COALESCE(SUM(amount), 0) n FROM expenses WHERE shift_id = ?', shift.id),
    sum(db, 'SELECT COALESCE(SUM(card), 0) n FROM sales WHERE shift_id = ?', shift.id)
  ])
  const expected = shift.opening + sales + paid - refunds - expenses
  return { ...shift, sales, paid, refunds, expenses, card, expected, difference: shift.counted == null ? null : shift.counted - expected }
}
export const currentShift = async (db, user) => { const s = await openShift(db, user.id); return s ? drawer(db, s) : null }
export const startShift = (db, user, b) => db.tx(async t => {
  await t.q('SELECT id FROM users WHERE id = ? FOR UPDATE', [user.id])
  if (await openShift(t, user.id)) throw new Refuse('shift_already_open')
  return { id: await t.insert('shifts', { user_id: user.id, opening: int(b.opening, 'amount'), opened_at: new Date() }) }
})
export async function closeShift(db, user, b) {
  const s = await openShift(db, user.id)
  if (!s) throw new Refuse('no_shift')
  s.counted = int(b.counted, 'amount'); s.closed_at = new Date()
  await db.q('UPDATE shifts SET counted = ?, closed_at = ? WHERE id = ? AND closed_at IS NULL', [s.counted, s.closed_at, s.id])
  return drawer(db, s)
}
export async function listShifts(db) {
  const rows = await db.q('SELECT s.*, u.name cashier FROM shifts s JOIN users u ON u.id = s.user_id ORDER BY s.id DESC LIMIT 60')
  return Promise.all(rows.map(s => drawer(db, s)))
}
