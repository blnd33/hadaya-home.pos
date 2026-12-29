// Runs a private MariaDB for development on port 3399, separate from any other database on this PC.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
const bin = process.env.MARIADB_BIN || 'C:/xampp/mysql/bin'
const dir = path.resolve('.devdb')
if (!existsSync(dir)) {
  const r = spawnSync(path.join(bin, 'mysql_install_db.exe'), [`--datadir=${dir}`], { stdio: 'inherit' })
  if (r.status !== 0) process.exit(r.status ?? 1)
}
const p = spawn(path.join(bin, 'mysqld.exe'), ['--no-defaults', `--datadir=${dir}`, '--port=3399', '--bind-address=127.0.0.1', '--console', '--character-set-server=utf8mb4'], { stdio: 'inherit' })
p.on('exit', c => process.exit(c ?? 0))
