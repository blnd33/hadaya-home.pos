import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import { Refuse, text, oneOf } from './check.js'
const COOKIE = 'hh_session', DAYS = 30
const hash = t => crypto.createHash('sha256').update(t).digest('hex')
const readCookie = req => (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1)
const pub = u => ({ id: u.id, name: u.name, username: u.username, role: u.role })
const password = v => { if (typeof v !== 'string' || v.length < 8 || v.length > 72) throw new Refuse('short_password'); return bcrypt.hash(v, 10) }
const DUMMY = bcrypt.hashSync('no-such-user', 10)

export function authModule(db, env) {
  const live = env.NODE_ENV === 'production'
  const fails = new Map() // address + username -> recent failures
  const tooMany = key => { const f = fails.get(key); return f && Date.now() - f.at < 10 * 60e3 && f.n >= 10 }
  const failed = key => {
    if (fails.size > 5000) fails.clear()
    const f = fails.get(key); fails.set(key, { n: f && Date.now() - f.at < 10 * 60e3 ? f.n + 1 : 1, at: Date.now() })
  }
  async function signIn(res, user) {
    const token = crypto.randomBytes(32).toString('hex')
    await db.q('DELETE FROM sessions WHERE expires_at < ?', [new Date()])
    await db.insert('sessions', { token_hash: hash(token), user_id: user.id, expires_at: new Date(Date.now() + DAYS * 86400e3) })
    res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: live, maxAge: DAYS * 86400e3, path: '/' })
    return pub(user)
  }
  return {
    async user(req) {
      const token = readCookie(req)
      if (!token) return null
      const u = await db.one('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1', [hash(token), new Date()])
      return u ? pub(u) : null
    },
    async status() { return { needsSetup: !(await db.one('SELECT id FROM users LIMIT 1')), needsCode: live || !!env.SETUP_CODE } },
    async setup(req, res) {
      if (await db.one('SELECT id FROM users LIMIT 1')) throw new Refuse('setup_done', 403)
      if (live && !env.SETUP_CODE) throw new Refuse('setup_code_missing', 403)
      if (env.SETUP_CODE) {
        if (tooMany('setup' + req.ip)) throw new Refuse('too_many_tries', 429)
        if (hash(String(req.body.code || '')) !== hash(env.SETUP_CODE)) { failed('setup' + req.ip); throw new Refuse('wrong_code', 403) }
      }
      const row = { name: text(req.body.name, 'name', { required: true, max: 80 }), username: text(req.body.username, 'username', { required: true, max: 50 }).toLowerCase(), password_hash: await password(req.body.password), role: 'admin' }
      const id = await db.insert('users', row)
      return signIn(res, { id, ...row })
    },
    async login(req, res) {
      const username = String(req.body.username || '').trim().toLowerCase(), key = req.ip + username
      if (tooMany(key)) throw new Refuse('too_many_tries', 429)
      const u = await db.one('SELECT * FROM users WHERE username = ? AND active = 1', [username])
      const ok = await bcrypt.compare(String(req.body.password || ''), u?.password_hash || DUMMY)
      if (!u || !ok) { failed(key); throw new Refuse('wrong_login', 401) }
      fails.delete(key)
      return signIn(res, u)
    },
    async logout(req, res) {
      const token = readCookie(req)
      if (token) await db.q('DELETE FROM sessions WHERE token_hash = ?', [hash(token)])
      res.clearCookie(COOKIE, { path: '/' })
      return { ok: true }
    },
    listUsers: () => db.q('SELECT id, name, username, role, active FROM users ORDER BY id'),
    async saveUser(id, b) {
      const row = { name: text(b.name, 'name', { required: true, max: 80 }), username: text(b.username, 'username', { required: true, max: 50 }).toLowerCase(), role: oneOf(b.role, ['admin', 'cashier'], 'role'), active: b.active === undefined ? 1 : b.active ? 1 : 0 }
      if (b.password || !id) row.password_hash = await password(b.password)
      return db.tx(async t => {
        if (!id) return { id: await t.insert('users', row) }
        const admins = await t.q("SELECT id FROM users WHERE role = 'admin' AND active = 1 FOR UPDATE")
        if ((row.role !== 'admin' || !row.active) && admins.length === 1 && admins[0].id === id) throw new Refuse('last_owner')
        await t.q('UPDATE users SET ? WHERE id = ?', [row, id])
        if (!row.active || row.password_hash) await t.q('DELETE FROM sessions WHERE user_id = ?', [id])
        return { id }
      })
    }
  }
}
