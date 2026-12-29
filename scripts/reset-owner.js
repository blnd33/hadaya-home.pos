// Sets a new password for an owner who forgot theirs. Runs on the server itself: see deploy/hadaya-password.
import { createInterface } from 'node:readline/promises'
import { createDb } from '../server/db.js'
import { authModule } from '../server/auth.js'
const e = process.env, rl = createInterface({ input: process.stdin, output: process.stdout })
const db = await createDb({ socketPath: e.DB_SOCKET || undefined, host: e.DB_HOST || '127.0.0.1', port: Number(e.DB_PORT || 3306), user: e.DB_USER, password: e.DB_PASSWORD, database: e.DB_NAME })
let done = false
rl.on('close', () => { if (!done) { console.log('\nNothing was changed.'); process.exit(1) } })
try {
  const auth = authModule(db, e), owners = await auth.owners()
  if (!owners.length) throw Error('There is no owner account yet. Create it on the website.')
  console.log(`Owner username: ${owners.join(', ')}`)
  const name = owners.length > 1 ? await rl.question('Which username? ') : owners[0]
  const first = await rl.question('New password (it shows while you type): ')
  if (first !== await rl.question('Type it again: ')) throw Error('The two passwords are different.')
  await auth.resetOwner(name, first)
  console.log(`Done. Sign in with username "${name}" and your new password.`)
} catch (x) {
  console.log({ short_password: 'The password is empty.', long_password: 'That password is too long.', not_found: 'There is no owner with that username.' }[x.code] || x.message, 'Nothing was changed.'); process.exitCode = 1
}
done = true; rl.close(); await db.end()
