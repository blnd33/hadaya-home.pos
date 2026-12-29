// Fills the PRACTICE shop with made-up staff, customers and three weeks of sales. Refuses any other database.
// Run: node --env-file=.env.demo scripts/practice.js
import { randomUUID } from 'node:crypto'
import { createDb } from '../server/db.js'
import { createSale } from '../server/sales.js'
import { ROLES } from '../shared/permissions.js'
const { DB_HOST: host, DB_PORT: port, DB_USER: user, DB_PASSWORD: password, DB_NAME: database } = process.env
if (!/demo|practice/.test(database || '')) { console.error('This only runs on the practice shop.'); process.exit(1) }
const db = await createDb({ host, port: Number(port), user, password, database })
let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, pick = a => a[Math.floor(rnd() * a.length)]
const staff = []
for (const [name, username, role] of [['سارة', 'practice-sara', 'cashier'], ['علي', 'practice-ali', 'cashier'], ['مريم', 'practice-maryam', 'manager'], ['حسن', 'practice-hassan', 'stock']]) {
  // No password that could sign in: these people exist only to fill the screens.
  const id = (await db.one('SELECT id FROM users WHERE username = ?', [username]))?.id || await db.insert('users', { name, username, role, password_hash: '!', max_discount: ROLES[role].max_discount })
  if (role !== 'stock') staff.push({ id, name, role, perms: ROLES[role].perms, max_discount: ROLES[role].max_discount })
}
const people = []
for (const [name, phone] of [['أم حيدر', '0770 000 0001'], ['زينب كريم', '0770 000 0002'], ['نور حسين', '0770 000 0003'], ['مصطفى جاسم', '0770 000 0004']]) people.push((await db.one('SELECT id FROM customers WHERE name = ?', [name]))?.id || await db.insert('customers', { name, phone, note: '' }))
await db.q('UPDATE products SET cost = ROUND(price * 0.6 / 250) * 250 WHERE cost = 0 AND id % 5 <> 0')
const goods = await db.q('SELECT id, price FROM products WHERE active = 1 AND price > 0 AND stock > 6 LIMIT 90')
let made = 0
for (let back = 20; back >= 0; back--) for (let i = 0, n = 5 + Math.floor(rnd() * 9); i < n; i++) {
  const lines = Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => pick(goods)).map(p => ({ product_id: p.id, qty: rnd() < .8 ? 1 : 2, price: p.price, discount: 0 })), total = lines.reduce((a, l) => a + l.qty * l.price, 0), how = rnd()
  const at = new Date(Date.now() - back * 86400e3); at.setUTCHours(7 + Math.floor(rnd() * 12), Math.floor(rnd() * 60), 0, 0); if (at > new Date()) continue
  const owes = how > .92, card = how > .68 && !owes
  const s = await createSale(db, owes ? staff[2] : pick(staff), { uuid: randomUUID(), lines, discount: null, payments: { cash: card || owes ? 0 : total, card: card ? total : 0, credit: owes ? total : 0 }, tendered: total, customer_id: owes ? pick(people) : null })
  await db.q('UPDATE sales SET created_at = ? WHERE id = ?', [at, s.id]); made++
}
for (const [category, amount, back] of [['إيجار', 750000, 12], ['كهرباء', 85000, 6], ['نقل بضاعة', 40000, 3], ['أكياس وتغليف', 32000, 1], ['ضيافة', 12000, 0]]) await db.insert('expenses', { user_id: staff[2].id, category, amount, note: '', created_at: new Date(Date.now() - back * 86400e3) })
console.log(made, 'practice sales added'); process.exit(0)
