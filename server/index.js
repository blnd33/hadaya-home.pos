import path from 'node:path'
import mysql from 'mysql2/promise'
import { createDb } from './db.js'
import { createApp } from './app.js'
const e = process.env
// DB_SOCKET (MySQL 8 on the same machine) is used instead of the host and port when it is set.
const conn = { socketPath: e.DB_SOCKET || undefined, host: e.DB_HOST || '127.0.0.1', port: Number(e.DB_PORT || 3306), user: e.DB_USER, password: e.DB_PASSWORD, database: e.DB_NAME }
if (e.NODE_ENV !== 'production') {
  const c = await mysql.createConnection({ ...conn, database: undefined })
  await c.query(`CREATE DATABASE IF NOT EXISTS \`${conn.database}\` CHARACTER SET utf8mb4`); await c.end()
}
const db = await createDb(conn, { seedFile: path.resolve(import.meta.dirname, '../data/hadaya_products.xlsx') })
const port = Number(e.PORT || 4000)
// HOST=127.0.0.1 keeps the live server reachable only through https.
createApp(db).listen(port, e.HOST || undefined, () => console.log(`Hadaya Home POS is running on port ${port}`))
