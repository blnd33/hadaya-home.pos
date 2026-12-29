import { OFFSET_HOURS, dayRange, localDay } from './time.js'
const DAY = c => `DATE_FORMAT(DATE_ADD(${c}, INTERVAL ${OFFSET_HOURS} HOUR), '%Y-%m-%d')`
// Sold lines and returned lines as one list, each on the day it happened.
// A return that did not go back to stock is still a loss, so its cost stays counted.
const FLOW = `(
  SELECT s.created_at at, i.product_id, i.qty, i.net money, i.qty * i.cost cost, IF(i.cost = 0, i.net, 0) unknown FROM sale_items i JOIN sales s ON s.id = i.sale_id WHERE s.created_at >= ? AND s.created_at < ?
  UNION ALL
  SELECT r.created_at, i.product_id, -ri.qty, -ri.amount, IF(ri.restock, -ri.qty * i.cost, 0), IF(i.cost = 0, -ri.amount, 0) FROM refund_items ri JOIN refunds r ON r.id = ri.refund_id JOIN sale_items i ON i.id = ri.sale_item_id WHERE r.created_at >= ? AND r.created_at < ?
) f`

export async function report(db, from, to) {
  const [a, z] = dayRange(from, to), two = [a, z], four = [a, z, a, z]
  const [flow, exp, sales, refunds, dayRows, products, categories, cashiers, expenses, stock] = await Promise.all([
    db.one(`SELECT COALESCE(SUM(money), 0) net, COALESCE(SUM(cost), 0) cost, COALESCE(SUM(unknown), 0) unknown_cost, COALESCE(SUM(qty), 0) pieces FROM ${FLOW}`, four),
    db.one('SELECT COALESCE(SUM(amount), 0) n FROM expenses WHERE created_at >= ? AND created_at < ?', two),
    db.one('SELECT COUNT(*) count, COALESCE(SUM(total), 0) gross, COALESCE(SUM(cash), 0) cash, COALESCE(SUM(card), 0) card, COALESCE(SUM(credit), 0) credit, COALESCE(SUM(flagged), 0) flagged FROM sales WHERE created_at >= ? AND created_at < ?', two),
    db.one('SELECT COALESCE(SUM(total), 0) n FROM refunds WHERE created_at >= ? AND created_at < ?', two),
    db.q(`SELECT ${DAY('at')} day, SUM(money) net FROM ${FLOW} GROUP BY day`, four),
    db.q(`SELECT p.id, p.name_ar, p.name_en, SUM(f.qty) qty, SUM(f.money) net FROM ${FLOW} JOIN products p ON p.id = f.product_id GROUP BY p.id, p.name_ar, p.name_en HAVING qty > 0 ORDER BY net DESC LIMIT 15`, four),
    db.q(`SELECT c.name_ar, c.name_en, SUM(f.qty) qty, SUM(f.money) net FROM ${FLOW} JOIN products p ON p.id = f.product_id LEFT JOIN categories c ON c.id = p.category_id GROUP BY c.id, c.name_ar, c.name_en ORDER BY net DESC`, four),
    db.q('SELECT u.name, COUNT(*) count, SUM(s.total) total FROM sales s JOIN users u ON u.id = s.user_id WHERE s.created_at >= ? AND s.created_at < ? GROUP BY u.id, u.name ORDER BY total DESC', two),
    db.q('SELECT category, SUM(amount) total FROM expenses WHERE created_at >= ? AND created_at < ? GROUP BY category ORDER BY total DESC', two),
    db.one('SELECT COALESCE(SUM(GREATEST(stock, 0) * price), 0) at_price, COALESCE(SUM(GREATEST(stock, 0) * cost), 0) at_cost, COALESCE(SUM(stock <= low_stock), 0) low, COALESCE(SUM(cost = 0), 0) no_cost FROM products WHERE active = 1')
  ])
  const byDay = new Map(dayRows.map(d => [d.day, d.net])), days = []
  for (let t = a.getTime(); t < z.getTime() && days.length < 400; t += 86400e3) { const day = localDay(new Date(t)); days.push({ day, net: byDay.get(day) || 0 }) }
  return { summary: { ...sales, ...flow, refunds: refunds.n, expenses: exp.n, profit: flow.net - flow.cost - exp.n }, days, products, categories, cashiers, expenses, stock }
}
