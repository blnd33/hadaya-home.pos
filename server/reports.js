import { OFFSET_HOURS, dayRange, localDay } from './time.js'
import { BALANCE_SQL } from './sales.js'
import { drawer } from './shifts.js'
import { makeCan } from '../shared/permissions.js'
const LOCAL = c => `DATE_ADD(${c}, INTERVAL ${OFFSET_HOURS} HOUR)`, DAY = c => `DATE_FORMAT(${LOCAL(c)}, '%Y-%m-%d')`

/**
 * Sold lines and returned lines as one list, each on the day it happened, optionally for one seller.
 * A return that did not go back to stock is still a loss, so its cost stays counted.
 */
function flow([a, z], uid) {
  const who = uid ? ' AND s.user_id = ?' : '', args = uid ? [a, z, uid] : [a, z]
  return { args: [...args, ...args], sql: `(
  SELECT s.created_at at, i.product_id, i.qty, i.net money, i.qty * i.cost cost, IF(i.cost = 0, i.net, 0) unknown FROM sale_items i JOIN sales s ON s.id = i.sale_id WHERE s.created_at >= ? AND s.created_at < ?${who}
  UNION ALL
  SELECT r.created_at, i.product_id, -ri.qty, -ri.amount, IF(ri.restock, -ri.qty * i.cost, 0), IF(i.cost = 0, -ri.amount, 0) FROM refund_items ri JOIN refunds r ON r.id = ri.refund_id JOIN sale_items i ON i.id = ri.sale_item_id JOIN sales s ON s.id = r.sale_id WHERE r.created_at >= ? AND r.created_at < ?${who}
) f` }
}
async function totals(db, range, uid) {
  const f = flow(range, uid), who = uid ? ' AND s.user_id = ?' : '', args = uid ? [...range, uid] : range
  const [goods, exp, sales, refunds] = await Promise.all([
    db.one(`SELECT COALESCE(SUM(money), 0) net, COALESCE(SUM(cost), 0) cost, COALESCE(SUM(unknown), 0) unknown_cost, COALESCE(SUM(qty), 0) pieces FROM ${f.sql}`, f.args),
    db.one('SELECT COALESCE(SUM(amount), 0) n FROM expenses WHERE created_at >= ? AND created_at < ?', range),
    db.one(`SELECT COUNT(*) count, COALESCE(SUM(total), 0) gross, COALESCE(SUM(discount), 0) discount, COALESCE(SUM(cash), 0) cash, COALESCE(SUM(card), 0) card, COALESCE(SUM(credit), 0) credit, COALESCE(SUM(flagged), 0) flagged FROM sales s WHERE created_at >= ? AND created_at < ?${who}`, args),
    db.one(`SELECT COALESCE(SUM(r.total), 0) n FROM refunds r JOIN sales s ON s.id = r.sale_id WHERE r.created_at >= ? AND r.created_at < ?${who}`, args)
  ])
  return { ...sales, ...goods, refunds: refunds.n, expenses: exp.n, profit: goods.net - goods.cost - exp.n }
}
const topProducts = (db, range, uid, limit) => { const f = flow(range, uid); return db.q(`SELECT p.id, p.name_ar, p.name_en, p.category_id, p.image_ver, p.stock, p.low_stock, SUM(f.qty) qty, SUM(f.money) net, SUM(f.cost) cost, SUM(f.unknown) unknown_cost FROM ${f.sql} JOIN products p ON p.id = f.product_id GROUP BY p.id HAVING qty > 0 ORDER BY net DESC LIMIT ${limit}`, f.args) }
const topCategories = (db, range, uid) => { const f = flow(range, uid); return db.q(`SELECT c.id, c.name_ar, c.name_en, SUM(f.qty) qty, SUM(f.money) net FROM ${f.sql} JOIN products p ON p.id = f.product_id LEFT JOIN categories c ON c.id = p.category_id GROUP BY c.id, c.name_ar, c.name_en ORDER BY net DESC`, f.args) }
const byCashier = (db, range) => db.q('SELECT u.id, u.name, COUNT(*) count, SUM(s.total) total, SUM(s.discount) discount FROM sales s JOIN users u ON u.id = s.user_id WHERE s.created_at >= ? AND s.created_at < ? GROUP BY u.id, u.name ORDER BY total DESC', range)
const stockValue = db => db.one('SELECT COUNT(*) products, COALESCE(SUM(GREATEST(stock, 0)), 0) pieces, COALESCE(SUM(GREATEST(stock, 0) * price), 0) at_price, COALESCE(SUM(GREATEST(stock, 0) * cost), 0) at_cost, COALESCE(SUM(stock <= low_stock AND stock > 0), 0) low, COALESCE(SUM(stock <= 0), 0) out_of, COALESCE(SUM(cost = 0), 0) no_cost FROM products WHERE active = 1')

const daysIn = ([a, z]) => { const out = []; for (let t = a.getTime(); t < z.getTime() && out.length < 400; t += 86400e3) out.push(localDay(new Date(t))); return out }
/** Net sales in every day (or hour of one day) of a range, zeros included. */
async function series(db, range, uid, by) {
  const f = flow(range, uid), slots = by === 'hour' ? Array.from({ length: 24 }, (_, h) => h) : daysIn(range)
  const rows = await db.q(`SELECT ${by === 'hour' ? `HOUR(${LOCAL('at')})` : DAY('at')} k, SUM(money) net FROM ${f.sql} GROUP BY k`, f.args)
  const got = new Map(rows.map(r => [r.k, r.net]))
  return { labels: slots, values: slots.map(k => got.get(k) || 0) }
}
const without = (o, ...keys) => { for (const k of keys) delete o[k]; return o }

/** The shop's results. Figures the reader may not see are left out. */
export async function report(db, from, to, can) {
  const range = dayRange(from, to)
  const [summary, days, hours, products, categories, cashiers, expenses, stock] = await Promise.all([
    totals(db, range), series(db, range, null, 'day'), series(db, range, null, 'hour'), topProducts(db, range, null, 100), topCategories(db, range), byCashier(db, range),
    db.q('SELECT category, SUM(amount) total FROM expenses WHERE created_at >= ? AND created_at < ? GROUP BY category ORDER BY total DESC', range), stockValue(db)])
  stock.low += stock.out_of
  const cost = can('products.cost'), spent = can('expenses.all')
  if (!cost) { without(summary, 'cost', 'unknown_cost'); without(stock, 'at_cost', 'no_cost'); products.forEach(p => without(p, 'cost', 'unknown_cost')) }
  if (!spent) without(summary, 'expenses')
  if (!cost || !spent) without(summary, 'profit')
  return { summary, days: days.labels.map((day, i) => ({ day, net: days.values[i] })), hours: hours.values, products, categories, ...(can('sales.all') && { cashiers }), ...(spent && { expenses }), stock }
}

/** What was sold in a period, for printing. `uid` limits it to one seller. Holds no costs, profit or expenses. */
export async function salesSummary(db, range, uid) {
  const [all, cashiers, { at }] = await Promise.all([totals(db, range, uid), uid ? null : byCashier(db, range),
    db.one(`SELECT MIN(created_at) at FROM sales${uid ? ' WHERE user_id = ?' : ''}`, uid ? [uid] : [])])
  const { count, pieces, gross, discount, refunds, net, cash, card, credit } = all
  return { first: at && localDay(new Date(at)), summary: { count, pieces, gross, discount, refunds, net, cash, card, credit }, ...(cashiers && { cashiers }) }
}

/** One screen for running the shop. Each part is sent only to people allowed to see it. */
export async function dashboard(db, user, from, to) {
  const can = makeCan(user), uid = can('sales.all') ? null : user.id, range = dayRange(from, to), [a, z] = range, length = z - a
  // While today is still running, compare with the same hours of the earlier period, not all of it.
  const past = [new Date(a - length), a], sofar = [past[0], new Date(Math.max(+past[0], Math.min(+z, Date.now()) - length))], by = length <= 86400e3 ? 'hour' : 'day'
  const sees = { cost: can('products.cost'), expenses: can('expenses.all'), sales: can('sales.view') }
  const maybe = (ok, fn) => ok ? fn() : undefined
  const [now, before, line, prior, top, categories, stock, low, recent, cashiers, open, people] = await Promise.all([
    totals(db, range, uid), totals(db, sofar, uid), series(db, range, uid, by), series(db, past, uid, by), topProducts(db, range, uid, 6), topCategories(db, range, uid),
    maybe(can('stock.view', 'products.view'), () => stockValue(db)),
    maybe(can('stock.view'), () => db.q('SELECT id, name_ar, name_en, category_id, image_ver, stock, low_stock FROM products WHERE active = 1 AND stock <= low_stock ORDER BY stock <= 0, stock, id LIMIT 6')),
    maybe(sees.sales, () => db.q(`SELECT s.id, s.total, s.cash, s.card, s.credit, s.flagged, s.created_at, u.name cashier, c.name customer, (SELECT SUM(qty) FROM sale_items WHERE sale_id = s.id) pieces FROM sales s JOIN users u ON u.id = s.user_id LEFT JOIN customers c ON c.id = s.customer_id ${uid ? 'WHERE s.user_id = ?' : ''} ORDER BY s.created_at DESC, s.id DESC LIMIT 7`, uid ? [uid] : [])),
    maybe(!uid, () => byCashier(db, range)),
    maybe(can('drawer.all'), async () => Promise.all((await db.q('SELECT s.*, u.name cashier FROM shifts s JOIN users u ON u.id = s.user_id WHERE closed_at IS NULL ORDER BY s.id')).map(s => drawer(db, s)))),
    maybe(can('customers.view'), () => db.q(`SELECT * FROM (SELECT c.id, c.name, c.phone, ${BALANCE_SQL} balance FROM customers c WHERE c.active = 1) x WHERE balance > 0 ORDER BY balance DESC`))
  ])
  for (const t of [now, before]) { if (uid || !sees.cost || !sees.expenses) without(t, 'cost', 'profit', 'unknown_cost'); if (!sees.expenses) without(t, 'expenses') }
  top.forEach(p => without(p, 'cost', 'unknown_cost'))
  const out = {
    own: !!uid, now, before, before_range: { from: localDay(past[0]), to: localDay(new Date(a - 1)) },
    trend: { by, labels: line.labels, now: line.values, before: prior.values }, top, categories,
    alerts: { flagged: uid ? 0 : now.flagged, ...(stock && { out: stock.out_of, low: stock.low, ...(sees.cost && { no_cost: stock.no_cost }) }) },
    recent, cashiers, drawers: open, low, debts: people && { total: people.reduce((s, p) => s + p.balance, 0), count: people.length, people: people.slice(0, 5) },
    stock: stock && can('stock.view') ? sees.cost ? stock : without(stock, 'at_cost', 'no_cost') : undefined
  }
  return JSON.parse(JSON.stringify(out))
}
