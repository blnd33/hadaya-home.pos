import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { createStore, get as kget, set as kset, del as kdel, values } from 'idb-keyval'
import { get, post } from './api.js'
import { translator, errorText } from './i18n.js'
import { createOutbox } from './outbox.js'
import { makeCan } from '../../shared/permissions.js'

const main = createStore('hadaya', 'main'), waiting = createStore('hadaya-outbox', 'sales')
const Ctx = createContext(null)
export const useApp = () => useContext(Ctx)
export const money = n => Number(n || 0).toLocaleString('en-US')

export function AppProvider({ children }) {
  const [lang, setLang] = useState(() => localStorage.lang === 'en' ? 'en' : 'ar')
  const [phase, setPhase] = useState('loading') // loading | setup | login | ready
  const [status, setStatus] = useState(null)
  const [raw, setRaw] = useState(null)
  const [online, setOnline] = useState(true)
  const [queue, setQueue] = useState([])
  const [toast, setToast] = useState(null)
  const t = useMemo(() => translator(lang), [lang])
  const box = useRef(null)
  box.current ??= createOutbox({ all: () => values(waiting), put: v => kset(v.sale.uuid, v, waiting), remove: k => kdel(k, waiting) }, s => post('/sales', s))

  useEffect(() => { localStorage.lang = lang; document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr' }, [lang])
  const say = useCallback((text, bad = false) => setToast({ text, bad, id: Date.now() }), [])
  useEffect(() => { if (!toast) return; const h = setTimeout(() => setToast(null), toast.bad ? 6000 : 2600); return () => clearTimeout(h) }, [toast])
  // Goes up whenever the person signed in may have changed, so a late answer for the last one is dropped.
  const era = useRef(0)
  /** Back to the door, leaving nothing of this person's shop data on the device. */
  const leave = useCallback(s => { era.current++; setRaw(null); setStatus(s); setPhase(s?.needsSetup ? 'setup' : 'login'); return kdel('catalog', main) }, [])
  const fail = useCallback(e => { if (e.status === 401 && e.code === 'signed_out') leave({ needsSetup: false }); if (!e.status) setOnline(false); say(errorText(e, lang), true) }, [lang, say, leave])

  const refresh = useCallback(async () => {
    const mine = era.current, late = () => mine !== era.current
    try {
      const me = await get('/me')
      if (late()) return null
      await box.current.flush(me.id)
      const list = await box.current.list(); setQueue(list)
      const c = await get('/catalog')
      if (late()) return null
      setRaw(c); setOnline(true); setPhase('ready'); await kset('catalog', c, main)
      return c
    } catch (e) {
      setQueue(await box.current.list())
      if (e.status === 401) { const s = await get('/status').catch(() => null); if (!late()) await leave(s); return null }
      const saved = await kget('catalog', main)
      if (late()) return null
      setOnline(false)
      if (saved) { setRaw(r => r || saved); setPhase('ready') } else setPhase('login')
      return null
    }
  }, [leave])
  const enter = useCallback(() => { era.current++; return refresh() }, [refresh])
  useEffect(() => {
    refresh()
    const again = () => { if (document.visibilityState === 'visible') refresh() }
    const h = setInterval(() => { if (raw || document.visibilityState === 'visible') again() }, 45000)
    addEventListener('online', again); document.addEventListener('visibilitychange', again)
    return () => { clearInterval(h); removeEventListener('online', again); document.removeEventListener('visibilitychange', again) }
  }, [refresh])

  // Stock on screen = the server's number minus sales still waiting on this device.
  const catalog = useMemo(() => {
    if (!raw) return null
    const sold = new Map()
    for (const { sale } of queue) for (const l of sale.lines) sold.set(l.product_id, (sold.get(l.product_id) || 0) + l.qty)
    const products = raw.products.map(p => sold.has(p.id) ? { ...p, stock: p.stock - sold.get(p.id) } : p)
    return { ...raw, products, byCode: new Map(products.map(p => [p.barcode, p])), byId: new Map(products.map(p => [p.id, p])) }
  }, [raw, queue])

  const sellNow = useCallback(async made => {
    const sale = { ...made, user_id: raw.user.id, user_name: raw.user.name }
    await box.current.add(sale) // safe on this device first
    try {
      const saved = await post('/sales', sale)
      await kdel(sale.uuid, waiting); refresh()
      return { id: saved.id }
    } catch (e) {
      if (e.status >= 400 && e.status < 500 && ![401, 408, 429].includes(e.status)) { await kdel(sale.uuid, waiting); throw e }
      setQueue(await box.current.list())
      if (e.status === 401) refresh(); else setOnline(false)
      return { id: null }
    }
  }, [refresh, raw])
  const signOut = useCallback(async () => {
    if (queue.length && !confirm(t('sign_out_wait'))) return
    try { await post('/logout') } catch (e) { return fail(e) }
    await leave({ needsSetup: false })
  }, [queue, t, fail, leave])
  const dropWaiting = useCallback(async id => { await kdel(id, waiting); setQueue(await box.current.list()) }, [])

  const nm = useCallback(o => (lang === 'en' && (o?.name_en || o?.shop_name_en)) || o?.name_ar || o?.shop_name_ar || '', [lang])
  const when = useCallback((d, time = true) => new Date(d).toLocaleString(lang === 'ar' ? 'ar-IQ-u-nu-latn' : 'en-GB', { timeZone: 'Asia/Baghdad', day: 'numeric', month: 'short', year: 'numeric', ...(time && { hour: 'numeric', minute: '2-digit', hour12: true }) }), [lang])
  const iqd = useCallback(n => `${money(n)} ${lang === 'ar' ? 'د.ع' : 'IQD'}`, [lang])
  const can = useMemo(() => makeCan(catalog?.user), [catalog?.user])
  const value = { lang, setLang, t, phase, status, catalog, online, queue, toast, say, fail, refresh, enter, sellNow, signOut, dropWaiting, nm, when, iqd, user: catalog?.user, can, settings: catalog?.settings }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

/**
 * Loads a page's data, again when `url` changes. Only the newest answer counts. With `keep`, the old
 * data stays on screen meanwhile; `stale` says the new data failed, so what is there is for another url.
 */
export function useLoad(url, { keep = false } = {}) {
  const [s, set] = useState({ data: null, of: null, error: null, busy: true }), turn = useRef(0)
  const load = useCallback(async () => {
    if (!url) return
    const mine = ++turn.current
    try { const data = await get(url); if (mine === turn.current) set({ data, of: url, error: null, busy: false }) } catch (error) { if (mine === turn.current) set(x => ({ ...x, error, busy: false })) }
  }, [url])
  useEffect(() => { set(x => ({ ...x, error: null, busy: !!url })); load(); return () => { turn.current++ } }, [load])
  const fits = s.of === url
  return { data: keep || fits ? s.data : null, error: s.error, busy: s.busy, stale: !!s.error && !fits, reload: load }
}
