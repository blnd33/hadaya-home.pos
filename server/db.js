import mysql from 'mysql2/promise'
import { readFile } from 'node:fs/promises'
import { importProducts } from './excel.js'

/** Opens the database, creates missing tables, and loads the shop's products the first time. */
export async function createDb(conn, { seedFile = null } = {}) {
  const pool = mysql.createPool({ ...conn, timezone: 'Z', charset: 'utf8mb4', decimalNumbers: true, connectionLimit: 10 })
  const wrap = c => ({
    q: async (sql, args = []) => (await c.query(sql, args))[0],
    one: async (sql, args = []) => (await c.query(sql, args))[0][0],
    insert: async (table, row) => (await c.query(`INSERT INTO ${table} SET ?`, [row]))[0].insertId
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
  if (seedFile && !(await db.one('SELECT id FROM products LIMIT 1'))) await importProducts(db, await readFile(seedFile), null)
  return db
}
