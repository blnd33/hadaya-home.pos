import mysql from 'mysql2/promise'
import { readFile } from 'node:fs/promises'
import { importProducts } from './excel.js'
import { ROLES } from '../shared/permissions.js'

/** Brings a database from an earlier version up to date. Safe to run every time. */
async function upgrade(db) {
  const cols = (await db.q('SHOW COLUMNS FROM users')).map(c => c.Field)
  if (!cols.includes('pin_hash')) await db.q('ALTER TABLE users ADD COLUMN pin_hash VARCHAR(100) NULL')
  if (!cols.includes('pin_drawer')) await db.q('ALTER TABLE users ADD COLUMN pin_drawer TINYINT NOT NULL DEFAULT 1')
  if (cols.includes('perms')) return
  await db.q('ALTER TABLE users MODIFY role VARCHAR(20) NOT NULL')
  if (!cols.includes('max_discount')) await db.q('ALTER TABLE users ADD COLUMN max_discount INT NOT NULL DEFAULT 0')
  if (!cols.includes('last_login')) await db.q('ALTER TABLE users ADD COLUMN last_login DATETIME NULL')
  // The two old shop-wide cashier rules become each cashier's own permissions.
  const old = Object.fromEntries((await db.q("SELECT k, v FROM settings WHERE k IN ('cashier_max_discount', 'cashier_refund')")).map(r => [r.k, JSON.parse(r.v)]))
  await db.q("UPDATE users SET max_discount = IF(role = 'admin', 100, ?)", [old.cashier_max_discount ?? ROLES.cashier.max_discount])
  // Filled under another name and renamed last: the final name means the upgrade finished.
  if (!cols.includes('perms_new')) await db.q('ALTER TABLE users ADD COLUMN perms_new TEXT NULL')
  if (old.cashier_refund) await db.q("UPDATE users SET perms_new = ? WHERE role = 'cashier'", [JSON.stringify([...ROLES.cashier.perms, 'sales.refund'])])
  await db.q('ALTER TABLE users CHANGE perms_new perms TEXT NULL')
}

/** Drops fractions of a second. MySQL 8 would round them up, moving a sale at 23:59:59.7 to the next day. */
const wholeSeconds = row => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v instanceof Date ? new Date(Math.floor(v / 1000) * 1000) : v]))

/** Opens the database, creates missing tables, and loads the shop's products the first time. */
export async function createDb(conn, { seedFile = null } = {}) {
  const pool = mysql.createPool({ ...conn, timezone: 'Z', charset: 'utf8mb4', decimalNumbers: true, connectionLimit: 10 })
  const wrap = c => ({
    q: async (sql, args = []) => (await c.query(sql, args))[0],
    one: async (sql, args = []) => (await c.query(sql, args))[0][0],
    insert: async (table, row) => (await c.query(`INSERT INTO ${table} SET ?`, [wholeSeconds(row)]))[0].insertId
  })
  const db = {
    ...wrap(pool),
    /** Runs fn in a transaction, retrying when two sales block each other. */
    async tx(fn) {
      for (let attempt = 1; ; attempt++) {
        const c = await pool.getConnection()
        try {
          await c.beginTransaction()
          const out = await fn(wrap(c))
          await c.commit()
          return out
        } catch (e) {
          await c.rollback()
          if (e.code !== 'ER_LOCK_DEADLOCK' || attempt >= 6) throw e
        } finally { c.release() }
        await new Promise(r => setTimeout(r, 15 * attempt + Math.random() * 30))
      }
    },
    end: () => pool.end()
  }
  const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8')
  for (const stmt of schema.split(/;\s*\n/)) if (stmt.trim()) await db.q(stmt)
  await upgrade(db)
  if (seedFile && !(await db.one('SELECT id FROM products LIMIT 1'))) await importProducts(db, await readFile(seedFile), null)
  return db
}
