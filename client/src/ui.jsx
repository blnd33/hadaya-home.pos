import { useEffect, useId, useRef, useState } from 'react'
import { X, Search, ScanLine, WifiOff } from 'lucide-react'
import { MARK } from '../../shared/mark.js'
import { latinDigits, createScanBuffer } from './scan.js'
import { useApp, money } from './store.jsx'

export const Mark = ({ size = 40, color = 'currentColor' }) => <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true"><path fill={color} d={MARK} /></svg>
export const Btn = ({ kind = '', icon: I, children, busy, ...p }) => <button type="button" className={`btn ${kind}`} disabled={busy || p.disabled} {...p}>{I && <I size={18} aria-hidden="true" />}{children && <span>{children}</span>}</button>
export const IconBtn = ({ icon: I, label, ...p }) => <button type="button" className="iconbtn" aria-label={label} title={label} {...p}><I size={20} /></button>

export function Modal({ title, onClose, children, foot, wide }) {
  const { t } = useApp(), ref = useRef(), id = useId()
  useEffect(() => {
    const d = ref.current; d.showModal()
    d.querySelector('[data-first]')?.focus()
    return () => d.close()
  }, [])
  return <dialog ref={ref} className={wide ? 'wide' : ''} aria-labelledby={id} onCancel={e => { e.preventDefault(); onClose() }}>
    <header><h2 id={id}>{title}</h2><IconBtn icon={X} label={t('close')} onClick={onClose} /></header>
    <div className="body">{children}</div>
    {foot && <footer>{foot}</footer>}
  </dialog>
}
export const Field = ({ label, hint, children, className = '' }) => <label className={`field ${className}`}><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
export const Text = ({ value, onChange, ...p }) => <input value={value ?? ''} onChange={e => onChange(e.target.value)} autoComplete="off" {...p} />

/** A whole number with thousands commas. Accepts Arabic digits. */
export function Num({ value, onChange, signed = false, ...p }) {
  const clean = s => { const x = latinDigits(s).replace(signed ? /[^\d-]/g : /[^\d]/g, ''); return x === '' ? '' : x === '-' ? '-' : Number(x.slice(0, 11)) }
  return <input inputMode={signed ? 'text' : 'numeric'} dir="ltr" autoComplete="off" value={value === '' || value == null ? '' : value === '-' ? '-' : money(value)} onChange={e => onChange(clean(e.target.value))} onFocus={e => e.target.select()} {...p} />
}
export const Check = ({ label, value, onChange }) => <label className="check"><input type="checkbox" checked={!!value} onChange={e => onChange(e.target.checked)} /><span>{label}</span></label>
export const Seg = ({ value, onChange, options, label }) => <div className="seg" role="group" aria-label={label}>{options.map(([v, l]) => <button type="button" key={v} aria-pressed={value === v} onClick={() => onChange(v)}>{l}</button>)}</div>
export const Page = ({ title, actions, children }) => <main className="page"><div className="pagehead"><h1>{title}</h1><div className="actions">{actions}</div></div>{children}</main>
export const Empty = ({ children, action }) => <div className="empty"><Mark size={56} /><p>{children}</p>{action}</div>
export function Loading({ of }) {
  const { t } = useApp()
  if (of?.error) return <div className="empty"><WifiOff size={40} /><p>{t(of.error.status ? 'try_again' : 'need_internet')}</p><Btn onClick={of.reload}>{t('try_again')}</Btn></div>
  return <div className="empty"><p>{t('loading')}…</p></div>
}
export const Thumb = ({ p, size = 44 }) => p.image_ver ? <img className="thumb" src={`/api/products/${p.id}/image?v=${p.image_ver}`} alt="" width={size} height={size} loading="lazy" /> : null

const today = (back = 0) => new Date(Date.now() + 3 * 3600e3 - back * 86400e3).toISOString().slice(0, 10)
export const useRange = (start = 0) => useState(() => ({ from: today(start), to: today() }))
export function Range({ value, onChange }) {
  const { t } = useApp(), d = today()
  const sets = [['today', d, d], ['yesterday', today(1), today(1)], ['week', today(6), d], ['month', d.slice(0, 8) + '01', d]]
  return <div className="range"><div className="chips">{sets.map(([k, from, to]) => <button key={k} type="button" className="chip" aria-pressed={value.from === from && value.to === to} onClick={() => onChange({ from, to })}>{t(k)}</button>)}</div>
    <label>{t('from')}<input type="date" value={value.from} max={value.to} onChange={e => e.target.value && onChange({ ...value, from: e.target.value })} /></label>
    <label>{t('to')}<input type="date" value={value.to} min={value.from} onChange={e => e.target.value && onChange({ ...value, to: e.target.value })} /></label></div>
}

/** Calls onScan for every barcode-scanner read while mounted. Ignores scans while a dialog is open. */
export function useScanner(onScan) {
  const cb = useRef(onScan); cb.current = onScan
  useEffect(() => {
    const buf = createScanBuffer()
    const h = e => {
      if (e.ctrlKey || e.altKey || e.metaKey) return
      const code = buf.feed(e, e.timeStamp)
      if (!code || document.querySelector('dialog[open]')) return
      e.preventDefault(); e.stopPropagation()
      cb.current(code)
    }
    addEventListener('keydown', h, true); return () => removeEventListener('keydown', h, true)
  }, [])
}

const fold = s => latinDigits(s).toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[\u064B-\u0652ـ]/g, '')
export const matches = (p, q) => { const hay = fold(`${p.name_ar} ${p.name_en} ${p.barcode}`); return fold(q).split(/\s+/).every(w => hay.includes(w)) }

/** Search box that also takes scanner and camera reads. Shows a pick list when `results` is set. */
export function ProductSearch({ q, setQ, onPick, results = true }) {
  const { t, catalog, nm, iqd, say } = useApp(), [cam, setCam] = useState(false)
  const byCode = code => { const p = catalog.byCode.get(code.trim()); setQ(''); if (p) onPick(p); else say(t('not_known', { x: code }), true) }
  useScanner(byCode)
  const found = results && q.trim() ? catalog.products.filter(p => matches(p, q)).slice(0, 8) : []
  return <div className="search">
    <Search size={20} aria-hidden="true" />
    <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('search')} aria-label={t('search')} autoComplete="off" onKeyDown={e => {
      if (e.key !== 'Enter' || !q.trim()) return
      const p = catalog.byCode.get(latinDigits(q).trim())
      if (p) { setQ(''); onPick(p) } else if (found.length === 1) { setQ(''); onPick(found[0]) }
    }} />
    <IconBtn icon={ScanLine} label={t('scan_camera')} onClick={() => setCam(true)} />
    {!!found.length && <ul className="results">{found.map(p => <li key={p.id}><button type="button" onClick={() => { setQ(''); onPick(p) }}><span>{nm(p)}</span><b>{iqd(p.price)}</b></button></li>)}</ul>}
    {cam && <Camera onClose={() => setCam(false)} onCode={c => { setCam(false); byCode(c) }} />}
  </div>
}
function Camera({ onClose, onCode }) {
  const { t } = useApp(), video = useRef(), [bad, setBad] = useState(false), cb = useRef(onCode)
  useEffect(() => {
    let stream, stop = false
    ;(async () => {
      try {
        const [{ BarcodeDetector, prepareZXingModule }, wasm] = await Promise.all([import('barcode-detector/ponyfill'), import('zxing-wasm/reader/zxing_reader.wasm?url')])
        prepareZXingModule({ overrides: { locateFile: (p, pre) => p.endsWith('.wasm') ? wasm.default : pre + p } })
        const det = new BarcodeDetector({ formats: ['code_128', 'ean_13', 'ean_8', 'upc_a', 'code_39'] })
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } })
        if (stop) return stream.getTracks().forEach(x => x.stop())
        video.current.srcObject = stream; await video.current.play()
        while (!stop) {
          const [hit] = await det.detect(video.current)
          if (hit && !stop) { navigator.vibrate?.(60); return cb.current(hit.rawValue) }
          await new Promise(r => setTimeout(r, 120))
        }
      } catch (e) { if (!stop) { console.error(e); setBad(true) } }
    })()
    return () => { stop = true; stream?.getTracks().forEach(x => x.stop()) }
  }, [])
  return <Modal title={t('scan_camera')} onClose={onClose}>{bad ? <p>{t('no_camera')}</p> : <><video ref={video} className="camera" muted playsInline /><p className="muted">{t('scan_hint')}</p></>}</Modal>
}
