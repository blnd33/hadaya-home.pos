import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import { Refuse, int, text, oneOf } from './check.js'
import { ROLES, ALL, cleanPerms, makeCan } from '../shared/permissions.js'
const COOKIE = 'hh_session', DAYS = 30
// Marks a device where people have signed in with their password. Only there can they use their PIN.
const DEVICE = 'hh_device', DEVICE_DAYS = 180, PIN_TRIES = 5
const hash = t => crypto.createHash('sha256').update(t).digest('hex')
const readCookie = (req, name = COOKIE) => (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(name + '='))?.slice(name.length + 1)
// No saved list means the person follows their role's preset.
const permsOf = u => u.role === 'admin' ? ALL : cleanPerms(u.perms ? JSON.parse(u.perms) : ROLES[u.role]?.perms)
const pub = u => ({ id: u.id, name: u.name, username: u.username, role: u.role, perms: permsOf(u), custom: u.role !== 'admin' && !!u.perms, max_discount: u.role === 'admin' ? 100 : u.max_discount, has_pin: !!u.pin_hash, pin_drawer: u.pin_drawer !== 0 })
/** Any password the person wants. bcrypt reads 72 bytes at most, so longer ones are refused rather than cut. */
const password = v => {
  if (typeof v !== 'string' || !v) throw new Refuse('short_password')
  if (Buffer.byteLength(v) > 72) throw new Refuse('long_password')
  return bcrypt.hash(v, 10)
}
/** What to save about a PIN: a new one, none, or nothing when it was left alone. */
const pinFields = async b => {
  if (b.pin && !(typeof b.pin === 'string' && /^\d{4,6}$/.test(b.pin))) throw new Refuse('bad_pin')
  return { ...(b.remove_pin || b.remove ? { pin_hash: null } : b.pin && { pin_hash: await bcrypt.hash(b.pin, 10) }), ...(b.pin_drawer !== undefined && { pin_drawer: b.pin_drawer ? 1 : 0 }) }
}
const DUMMY = bcrypt.hashSync('no-such-user', 10)

export function authModule(db, env) {
  const live = env.NODE_ENV === 'production'
  const fails = new Map() // address + username -> recent failures
  const tooMany = (key, max = 10) => { const f = fails.get(key); return f && Date.now() - f.at < 10 * 60e3 && f.n >= max }
  const failed = key => {
    if (fails.size > 5000) fails.clear()
    const f = fails.get(key); fails.set(key, { n: f && Date.now() - f.at < 10 * 60e3 ? f.n + 1 : 1, at: Date.now() })
  }
  /** This device's mark, if people have signed in here before. */
  const device = async req => {
    const token = readCookie(req, DEVICE), d = token && hash(token)
    return d && await db.one('SELECT user_id FROM device_users WHERE device_hash = ? AND expires_at > ? LIMIT 1', [d, new Date()]) ? { token, d } : null
  }
  const knows = async (d, userId) => !!d && !!await db.one('SELECT user_id FROM device_users WHERE device_hash = ? AND user_id = ? AND expires_at > ?', [d.d, userId, new Date()])
  /** After a correct password: this person may use their PIN here, with fresh tries. */
  async function remember(req, res, userId) {
    const token = (await device(req))?.token || crypto.randomBytes(32).toString('hex')
    await db.q('DELETE FROM device_users WHERE expires_at < ?', [new Date()])
    await db.q('REPLACE INTO device_users (device_hash, user_id, tries, expires_at) VALUES (?, ?, 0, ?)', [hash(token), userId, new Date(Date.now() + DEVICE_DAYS * 86400e3)])
    res.cookie(DEVICE, token, { httpOnly: true, sameSite: 'strict', secure: live, maxAge: DEVICE_DAYS * 86400e3, path: '/' })
  }
  async function signIn(res, user) {
    const token = crypto.randomBytes(32).toString('hex')
    await db.q('DELETE FROM sessions WHERE expires_at < ?', [new Date()])
    await db.insert('sessions', { token_hash: hash(token), user_id: user.id, expires_at: new Date(Date.now() + DAYS * 86400e3) })
    await db.q('UPDATE users SET last_login = ? WHERE id = ?', [new Date(), user.id])
    res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: live, maxAge: DAYS * 86400e3, path: '/' })
    return pub(user)
  }
  /** Stops unless the signed-in person also typed their password. */
  async function ownPassword(req) {
    const key = 'own' + req.user.id
    if (tooMany(key)) throw new Refuse('too_many_tries', 429)
    const u = await db.one('SELECT password_hash FROM users WHERE id = ?', [req.user.id])
    if (!await bcrypt.compare(String(req.body.current || ''), u.password_hash)) { failed(key); throw new Refuse('wrong_password') }
  }
  /**
   * Adds (id null) or changes a person. Only the owner can manage owners. Anyone else
   * can only manage people who have no more access than they do, and never themselves.
   */
  async function save(actor, id, b) {
    const role = oneOf(b.role, Object.keys(ROLES), 'role'), denied = () => new Refuse('not_allowed', 403)
    const row = { name: text(b.name, 'name', { required: true, max: 80 }), username: text(b.username, 'username', { required: true, max: 50 }).toLowerCase(), role, active: b.active === undefined ? 1 : b.active ? 1 : 0 }
    if (b.password || !id) row.password_hash = await password(b.password)
    Object.assign(row, await pinFields(b))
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
      if (!row.active || row.password_hash) for (const table of ['sessions', 'device_users']) await t.q(`DELETE FROM ${table} WHERE user_id = ?`, [id])
      return { id }
    }).catch(e => { throw e.code === 'ER_DUP_ENTRY' ? new Refuse('username_taken') : e })
  }
  return {
    async user(req) {
      const token = readCookie(req)
      if (!token) return null
      const u = await db.one('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1', [hash(token), new Date()])
      return u ? pub(u) : null
    },
    /** `people` are those who can sign in on this device with a PIN. */
    async status(req) {
      const d = await device(req)
      const people = d ? await db.q('SELECT u.id, u.name, u.role FROM device_users d JOIN users u ON u.id = d.user_id WHERE d.device_hash = ? AND d.expires_at > ? AND d.tries < ? AND u.active = 1 AND u.pin_hash IS NOT NULL ORDER BY u.name', [d.d, new Date(), PIN_TRIES]) : []
      return { needsSetup: !(await db.one('SELECT id FROM users LIMIT 1')), needsCode: live || !!env.SETUP_CODE, people }
    },
    async setup(req, res) {
      if (await db.one('SELECT id FROM users LIMIT 1')) throw new Refuse('setup_done', 403)
      if (live && !env.SETUP_CODE) throw new Refuse('setup_code_missing', 403)
      if (env.SETUP_CODE) {
        if (tooMany('setup' + req.ip)) throw new Refuse('too_many_tries', 429)
        if (hash(String(req.body.code || '')) !== hash(env.SETUP_CODE)) { failed('setup' + req.ip); throw new Refuse('wrong_code', 403) }
      }
      const row = { name: text(req.body.name, 'name', { required: true, max: 80 }), username: text(req.body.username, 'username', { required: true, max: 50 }).toLowerCase(), password_hash: await password(req.body.password), role: 'admin', max_discount: 100 }
      const id = await db.insert('users', row)
      await remember(req, res, id)
      return signIn(res, { id, ...row })
    },
    async login(req, res) {
      const username = String(req.body.username || '').trim().toLowerCase(), key = req.ip + username
      if (tooMany(key)) throw new Refuse('too_many_tries', 429)
      const u = await db.one('SELECT * FROM users WHERE username = ? AND active = 1', [username])
      // Short passwords are allowed, so guessing one name from many addresses is stopped too, except on that person's own devices.
      if (tooMany('name ' + username, 60) && !(u && await knows(await device(req), u.id))) throw new Refuse('too_many_tries', 429)
      const ok = await bcrypt.compare(String(req.body.password || ''), u?.password_hash || DUMMY)
      if (!u || !ok) { failed(key); failed('name ' + username); throw new Refuse('wrong_login', 401) }
      fails.delete(key)
      await remember(req, res, u.id)
      return signIn(res, u)
    },
    async loginPin(req, res) {
      const d = await device(req), id = int(req.body.user_id, 'id', { min: 1 })
      const u = await knows(d, id) ? await db.one('SELECT * FROM users WHERE id = ? AND active = 1 AND pin_hash IS NOT NULL', [id]) : null
      if (!u) throw new Refuse('wrong_login', 401)
      // Counted before checking, so many tries at once cannot get past the limit.
      const counted = await db.q('UPDATE device_users SET tries = tries + 1 WHERE device_hash = ? AND user_id = ? AND tries < ?', [d.d, id, PIN_TRIES])
      if (!counted.affectedRows) throw new Refuse('pin_locked', 429)
      if (!await bcrypt.compare(String(req.body.pin || ''), u.pin_hash)) throw new Refuse('wrong_pin', 401)
      await db.q('UPDATE device_users SET tries = 0 WHERE device_hash = ? AND user_id = ?', [d.d, id])
      return signIn(res, u)
    },
    /** Before opening or closing the drawer, for people who have a PIN and want it asked. */
    async drawerPin(req) {
      const u = await db.one('SELECT pin_hash, pin_drawer FROM users WHERE id = ?', [req.user.id]), key = 'pin' + req.user.id
      if (!u.pin_hash || !u.pin_drawer) return
      if (!req.body.pin) throw new Refuse('pin_needed')
      if (tooMany(key, PIN_TRIES)) throw new Refuse('too_many_tries', 429)
      failed(key)
      if (!await bcrypt.compare(String(req.body.pin), u.pin_hash)) throw new Refuse('wrong_pin')
      fails.delete(key)
    },
    async logout(req, res) {
      const token = readCookie(req)
      if (token) await db.q('DELETE FROM sessions WHERE token_hash = ?', [hash(token)])
      res.clearCookie(COOKIE, { path: '/' })
      return { ok: true }
    },
    async changePassword(req) {
      await ownPassword(req)
      await db.q('UPDATE users SET password_hash = ? WHERE id = ?', [await password(req.body.password), req.user.id])
      await db.q('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?', [req.user.id, hash(readCookie(req))])
      await db.q('DELETE FROM device_users WHERE user_id = ? AND device_hash <> ?', [req.user.id, hash(readCookie(req, DEVICE) || '')])
      return { ok: true }
    },
    async changePin(req, res) {
      await ownPassword(req)
      const row = await pinFields(req.body)
      if (Object.keys(row).length) await db.q('UPDATE users SET ? WHERE id = ?', [row, req.user.id])
      await remember(req, res, req.user.id)
      fails.delete('pin' + req.user.id)
      return { ok: true }
    },
    owners: async () => (await db.q("SELECT username FROM users WHERE role = 'admin' AND active = 1 ORDER BY id")).map(u => u.username),
    /** For a forgotten owner password. Used only by scripts/reset-owner.js on the server itself, never by a page. */
    async resetOwner(username, value) {
      const u = await db.one("SELECT id FROM users WHERE username = ? AND role = 'admin' AND active = 1", [String(username).trim().toLowerCase()])
      if (!u) throw new Refuse('not_found', 404)
      await db.q('UPDATE users SET password_hash = ? WHERE id = ?', [await password(value), u.id])
      for (const table of ['sessions', 'device_users']) await db.q(`DELETE FROM ${table} WHERE user_id = ?`, [u.id])
    },
    /** Everyone, and if `sales` what each sold in the last 30 days. */
    async listUsers({ sales = true } = {}) {
      const rows = await db.q('SELECT u.*, COALESCE(s.n, 0) sales, COALESCE(s.total, 0) sold FROM users u LEFT JOIN (SELECT user_id, COUNT(*) n, SUM(total) total FROM sales WHERE created_at >= ? GROUP BY user_id) s ON s.user_id = u.id ORDER BY u.active DESC, u.id', [new Date(Date.now() - 30 * 86400e3)])
      return rows.map(u => ({ ...pub(u), active: u.active, last_login: u.last_login, ...(sales && { sales: u.sales, sold: u.sold }) }))
    },
    async saveUser(req, res, id) {
      const saved = await save(req.user, id, req.body)
      // Whoever gives a PIN does it on the shop's device, so the name appears there straight away.
      if (req.body.pin) await remember(req, res, saved.id)
      return saved
    }
  }
}
