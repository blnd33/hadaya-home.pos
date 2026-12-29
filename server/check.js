/** An error the person using the app can act on. `code` is translated by the screens. */
export class Refuse extends Error { constructor(code, status = 400) { super(code); this.code = code; this.status = status } }
const MAX = 2_000_000_000
export const int = (v, name, { min = 0, max = MAX } = {}) => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v
  if (!Number.isInteger(n) || n < min || n > max) throw new Refuse(`bad_${name}`)
  return n
}
export const text = (v, name, { max = 200, required = false } = {}) => {
  const s = String(v ?? '').trim()
  if (required && !s) throw new Refuse(`missing_${name}`)
  if (s.length > max) throw new Refuse(`long_${name}`)
  return s
}
export const uuid = v => { if (!/^[0-9a-f-]{36}$/i.test(v || '')) throw new Refuse('bad_uuid'); return v }
export const oneOf = (v, list, name) => { if (!list.includes(v)) throw new Refuse(`bad_${name}`); return v }
