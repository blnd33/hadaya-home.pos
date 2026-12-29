import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { createStore, get as kget, set as kset, del as kdel, values } from 'idb-keyval'
import { get, post } from './api.js'
import { translator, errorText } from './i18n.js'
import { createOutbox } from './outbox.js'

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
  const fail = useCallback(e => { if (e.status === 401 && e.code === 'signed_out') setPhase('login'); if (!e.status) setOnline(false); say(errorText(e, lang), true) }, [lang, say])

  const refresh = useCallback(async () => {
    try {
      await box.current.flush()
      const list = await box.current.list(); setQueue(list)
      const c = await get('/catalog')
      setRaw(c); setOnline(true); setPhase('ready'); await kset('catalog', c, main)
      return c
    } catch (e) {
      setQueue(await box.current.list())
      if (e.status === 401) { const s = await get('/status').catch(() => null); setStatus(s); setPhase(s?.needsSetup ? 'setup' : 'login'); return null }
      setOnline(false)
      const saved = await kget('catalog', main)
      if (saved) { setRaw(r => r || saved); setPhase('ready') } else setPhase('login')
      return null
    }
  }, [])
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

  const sellNow = useCallback(async sale => {
    await box.current.add(sale) // safe on this device first
    try {
      const saved = await post('/sales', sale)
      await kdel(sale.uuid, waiting); refresh()
      return { id: saved.id }
    } catch (e) {
      if (e.status >= 400 && e.status < 500 && ![401, 408, 429].includes(e.status)) { await kdel(sale.uuid, waiting); throw e }
      setQueue(await box.current.list()); setOnline(false)
      return { id: null }
    }
  }, [refresh])
  const signOut = useCallback(async () => {
    if (queue.length && !confirm(t('sign_out_wait'))) return
    try { await post('/logout') } catch (e) { return fail(e) }
    await kdel('catalog', main); setRaw(null); setStatus({ needsSetup: false }); setPhase('login')
  }, [queue, t, fail])
  const dropWaiting = useCallback(async id => { await kdel(id, waiting); setQueue(await box.current.list()) }, [])

  const nm = useCallback(o => (lang === 'en' && (o?.name_en || o?.shop_name_en)) || o?.name_ar || o?.shop_name_ar || '', [lang])
  const when = useCallback((d, time = true) => new Date(d).toLocaleString(lang === 'ar' ? 'ar-IQ-u-nu-latn' : 'en-GB', { timeZone: 'Asia/Baghdad', day: 'numeric', month: 'short', year: 'numeric', ...(time && { hour: 'numeric', minute: '2-digit', hour12: true }) }), [lang])
  const iqd = useCallback(n => `${money(n)} ${lang === 'ar' ? 'د.ع' : 'IQD'}`, [lang])
  const value = { lang, setLang, t, phase, status, catalog, online, queue, toast, say, fail, refresh, sellNow, signOut, dropWaiting, nm, when, iqd, user: catalog?.user, owner: catalog?.user?.role === 'admin', settings: catalog?.settings }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

/** Loads a page's data, reloading when `url` changes. */
export function useLoad(url) {
  const [state, set] = useState({ data: null, error: null })
  const load = useCallback(async () => { if (!url) return; try { set({ data: await get(url), error: null }) } catch (e) { set(s => ({ ...s, error: e })) } }, [url])
  useEffect(() => { let live = true; set({ data: null, error: null }); if (url) get(url).then(data => live && set({ data, error: null }), error => live && set({ data: null, error })); return () => { live = false } }, [url])
  return { ...state, reload: load }
}
