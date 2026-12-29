import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import { Refuse, int, text, oneOf } from './check.js'
import { ROLES, ALL, cleanPerms, makeCan } from '../shared/permissions.js'
const COOKIE = 'hh_session', DAYS = 30
const hash = t => crypto.createHash('sha256').update(t).digest('hex')
const readCookie = req => (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1)
// No saved list means the person follows their role's preset.
const permsOf = u => u.role === 'admin' ? ALL : cleanPerms(u.perms ? JSON.parse(u.perms) : ROLES[u.role]?.perms)
const pub = u => ({ id: u.id, name: u.name, username: u.username, role: u.role, perms: permsOf(u), custom: u.role !== 'admin' && !!u.perms, max_discount: u.role === 'admin' ? 100 : u.max_discount })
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
    await db.q('UPDATE users SET last_login = ? WHERE id = ?', [new Date(), user.id])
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
      const row = { name: text(req.body.name, 'name', { required: true, max: 80 }), username: text(req.body.username, 'username', { required: true, max: 50 }).toLowerCase(), password_hash: await password(req.body.password), role: 'admin', max_discount: 100 }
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
    async changePassword(req) {
      const key = 'own' + req.user.id
      if (tooMany(key)) throw new Refuse('too_many_tries', 429)
      const u = await db.one('SELECT password_hash FROM users WHERE id = ?', [req.user.id])
      if (!await bcrypt.compare(String(req.body.current || ''), u.password_hash)) { failed(key); throw new Refuse('wrong_password') }
      await db.q('UPDATE users SET password_hash = ? WHERE id = ?', [await password(req.body.password), req.user.id])
      await db.q('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?', [req.user.id, hash(readCookie(req))])
      return { ok: true }
    },
    /** Everyone, and if `sales` what each sold in the last 30 days. */
    async listUsers({ sales = true } = {}) {
      const rows = await db.q('SELECT u.*, COALESCE(s.n, 0) sales, COALESCE(s.total, 0) sold FROM users u LEFT JOIN (SELECT user_id, COUNT(*) n, SUM(total) total FROM sales WHERE created_at >= ? GROUP BY user_id) s ON s.user_id = u.id ORDER BY u.active DESC, u.id', [new Date(Date.now() - 30 * 86400e3)])
      return rows.map(u => ({ ...pub(u), active: u.active, last_login: u.last_login, ...(sales && { sales: u.sales, sold: u.sold }) }))
    },
    /**
     * Adds (id null) or changes a person. Only the owner can manage owners. Anyone else
     * can only manage people who have no more access than they do, and never themselves.
     */
    async saveUser(actor, id, b) {
      const role = oneOf(b.role, Object.keys(ROLES), 'role'), denied = () => new Refuse('not_allowed', 403)
      const row = { name: text(b.name, 'name', { required: true, max: 80 }), username: text(b.username, 'username', { required: true, max: 50 }).toLowerCase(), role, active: b.active === undefined ? 1 : b.active ? 1 : 0 }
      if (b.password || !id) row.password_hash = await password(b.password)
      return db.tx(async t => {
        const old = id ? await t.one('SELECT * FROM users WHERE id = ? FOR UPDATE', [id]) : null
        if (id && !old) throw new Refuse('not_found', 404)
        const same = old && old.role === role
        const list = Array.isArray(b.perms) ? cleanPerms(b.perms) : same ? permsOf(old) : cleanPerms(ROLES[role].perms)
        row.perms = role === 'admin' || list.join() === cleanPerms(ROLES[role].perms).join() ? null : JSON.stringify(list)
        row.max_discount = role === 'admin' ? 100 : b.max_discount === undefined ? same ? old.max_discount : ROLES[role].max_discount : int(b.max_discount, 'max_discount', { max: 100 })
        if (actor.role !== 'admin') {
          const can = makeCan(actor), within = u => u.role !== 'admin' && permsOf(u).every(x => can(x)) && u.max_discount <= actor.max_discount
          if (id === actor.id || !within(row) || (old && !within(old))) throw denied()
        }
        if (!id) return { id: await t.insert('users', row) }
        const admins = await t.q("SELECT id FROM users WHERE role = 'admin' AND active = 1 FOR UPDATE")
        if ((role !== 'admin' || !row.active) && admins.length === 1 && admins[0].id === id) throw new Refuse('last_owner')
        await t.q('UPDATE users SET ? WHERE id = ?', [row, id])
        if (!row.active || row.password_hash) await t.q('DELETE FROM sessions WHERE user_id = ?', [id])
        return { id }
      }).catch(e => { throw e.code === 'ER_DUP_ENTRY' ? new Refuse('username_taken') : e })
    }
  }
}
