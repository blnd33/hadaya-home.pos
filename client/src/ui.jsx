import { useEffect, useId, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { X, Search, ScanLine, WifiOff, ArrowUp, ArrowDown, ArrowUpRight, ArrowDownRight, Ellipsis, Delete } from 'lucide-react'
import { MARK } from '../../shared/mark.js'
import { latinDigits, createScanBuffer } from './scan.js'
import { useApp, money } from './store.jsx'
import { categoryIcon } from './category.js'

export const Mark = ({ size = 40, color = 'currentColor' }) => <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true"><path fill={color} d={MARK} /></svg>
export const Btn = ({ kind = '', icon: I, children, busy, disabled, ...p }) => <button type="button" className={`btn ${kind}`} {...p} disabled={busy || disabled}>{I && <I size={18} aria-hidden="true" />}{children && <span>{children}</span>}</button>
export const IconBtn = ({ icon: I, label, ...p }) => <button type="button" className="iconbtn" aria-label={label} title={label} {...p}><I size={20} /></button>

/** `side` opens as a sheet along the edge, for details of something in a list. */
export function Modal({ title, onClose, children, foot, wide, side, tray }) {
  const { t } = useApp(), ref = useRef(), id = useId()
  useEffect(() => {
    const d = ref.current; d.showModal()
    ;(d.querySelector('[data-first]') || d).focus()
    return () => d.close()
  }, [])
  return <dialog ref={ref} tabIndex={-1} className={side ? 'sheet' : tray ? 'tray' : wide ? 'wide' : ''} onClick={e => { if ((side || tray) && e.target === ref.current) onClose() }} aria-labelledby={id} onCancel={e => { if (e.target !== ref.current) return; e.preventDefault(); onClose() }}>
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
/** A PIN field for typing a new one, 4 to 6 digits. Accepts Arabic digits. */
export const PinInput = ({ value, onChange, ...p }) => <input type="password" inputMode="numeric" dir="ltr" autoComplete="new-password" maxLength={6} pattern="[0-9]{4,6}" value={value || ''} onChange={e => onChange(latinDigits(e.target.value).replace(/\D/g, ''))} {...p} />
/** Number keys for entering a PIN by touch or keyboard. `onDone` gets the PIN; it is cleared if that fails. */
export function PinPad({ onDone, label }) {
  const { t } = useApp(), [pin, setPin] = useState(''), [busy, setBusy] = useState(false), box = useRef(), ready = pin.length >= 4 && !busy
  const add = d => setPin(p => (p + d).slice(0, 6))
  const go = async e => { e.preventDefault(); e.stopPropagation(); if (!ready) return; setBusy(true); try { await onDone(pin) } finally { setBusy(false); setPin(''); box.current?.focus() } }
  // inputMode none: the keys below are used instead of the phone's own keyboard.
  return <form className="pinpad" onSubmit={go}>
    <input ref={box} data-first autoFocus type="password" inputMode="none" autoComplete="off" dir="ltr" maxLength={6} aria-label={label} value={pin} onChange={e => setPin(latinDigits(e.target.value).replace(/\D/g, ''))} />
    <div className="pinkeys" dir="ltr">{[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => <button type="button" key={d} onClick={() => add(d)}>{d}</button>)}
      <button type="button" className="soft" aria-label={t('erase')} onClick={() => setPin(p => p.slice(0, -1))}><Delete size={24} aria-hidden="true" /></button><button type="button" onClick={() => add(0)}>0</button><span /></div>
    <button className="btn money" disabled={!ready}>{t('confirm')}</button>
  </form>
}
export const Check = ({ label, value, onChange }) => <label className="check"><input type="checkbox" checked={!!value} onChange={e => onChange(e.target.checked)} /><span>{label}</span></label>
export const Seg = ({ value, onChange, options, label }) => <div className="seg" role="group" aria-label={label}>{options.map(([v, l]) => <button type="button" key={v} aria-pressed={value === v} onClick={() => onChange(v)}>{l}</button>)}</div>
export const Page = ({ title, actions, children, className = '' }) => <main className={`page ${className}`}><div className="pagehead"><h1>{title}</h1>{actions && <div className="actions">{actions}</div>}</div>{children}</main>
export const Empty = ({ children, action }) => <div className="empty"><Mark size={56} /><p>{children}</p>{action}</div>
export function Loading({ of }) {
  const { t } = useApp()
  if (of?.error) return <div className="empty"><WifiOff size={40} /><p>{t(of.error.status ? 'try_again' : 'need_internet')}</p><Btn onClick={of.reload}>{t('try_again')}</Btn></div>
  return <div className="skel" role="status" aria-label={t('loading')} style={{ height: 220 }} />
}
export const CatIcon = ({ id, size = 44 }) => {
  const { catalog } = useApp(), I = categoryIcon(catalog.categories.find(c => c.id === id)?.name_ar)
  return <span className={`cat c${(id || 0) % 6}`} style={{ width: size, height: size }} aria-hidden="true"><I size={Math.round(size * .5)} strokeWidth={1.75} /></span>
}
/** The product's photo, or its category's picture when it has none. */
export const Thumb = ({ p, size = 44 }) => p.image_ver ? <img className="thumb" src={`/api/products/${p.id}/image?v=${p.image_ver}`} alt="" width={size} height={size} loading="lazy" /> : <CatIcon id={p.category_id} size={size} />
/** How much is left, in words, coloured when it is low or gone. */
export function Level({ p }) {
  const { t } = useApp(), few = p.stock <= p.low_stock
  return <span className={p.stock <= 0 ? 'out strong' : few ? 'low strong' : 'num'}>{p.stock <= 0 ? <>{t('out')}{p.stock < 0 && <bdi dir="ltr"> ({p.stock})</bdi>}</> : t('left_n', { n: money(p.stock) })}</span>
}
/** Open or shut, closing on Escape or a press outside `box`. */
export function useMenu() {
  const [open, setOpen] = useState(false), box = useRef()
  useEffect(() => {
    if (!open) return
    const h = e => { if (e.key === 'Escape' || (e.type === 'pointerdown' && !box.current.contains(e.target))) setOpen(false) }
    addEventListener('pointerdown', h); addEventListener('keydown', h); return () => { removeEventListener('pointerdown', h); removeEventListener('keydown', h) }
  }, [open])
  return [open, setOpen, box]
}
/** Page actions that sit side by side where there is room and behind one button on phones. Each is { icon, label, href or onClick }. */
export function MoreActions({ items }) {
  const { t } = useApp(), [open, setOpen, box] = useMenu()
  const each = className => items.map(({ icon: I, label, href, onClick }) => href ? <a key={label} className={className} href={href} download onClick={() => setOpen(false)}><I size={18} aria-hidden="true" /><span>{label}</span></a> : <button type="button" key={label} className={className} onClick={() => { setOpen(false); onClick() }}><I size={18} aria-hidden="true" /><span>{label}</span></button>)
  return <><div className="actions roomy">{each('btn quiet')}</div><div className="usermenu tight" ref={box}><button type="button" className="btn quiet" aria-expanded={open} aria-label={t('more')} onClick={() => setOpen(o => !o)}><Ellipsis size={20} aria-hidden="true" /></button>{open && <div className="menu">{each('')}</div>}</div></>
}
const HUE = { admin: 0, manager: 3, cashier: 1, stock: 2, accountant: 5 }
export const Avatar = ({ user, big }) => <span className={`avatar c${HUE[user.role] ?? 4} ${big ? 'big' : ''} ${user.active === 0 ? 'off' : ''}`} aria-hidden="true">{[...user.name][0]?.toUpperCase()}</span>

export const Panel = ({ title, link, children, flush, className = '' }) => <section className={`panel ${flush ? 'flush' : ''} ${className}`}>{(title || link) && <header><h2>{title}</h2>{link}</header>}{children}</section>
/** A row of numbers. Each item is [label, value, note]. */
export const Figures = ({ items }) => <dl className="figures">{items.filter(Boolean).map(([label, value, note]) => <div key={label}><dt>{label}</dt><dd>{value}</dd>{note && <dd>{note}</dd>}</div>)}</dl>
/** Change against an earlier number. `bad` means going up is not good news. */
export function Delta({ now, before, bad }) {
  const { t } = useApp()
  if (!before) return null
  const pct = Math.round((now - before) / Math.abs(before) * 100), up = pct > 0, tone = !pct ? 'flat' : up !== !!bad ? 'up' : 'down'
  return <span className={`delta ${tone}`}>{pct !== 0 && (up ? <ArrowUpRight size={15} aria-hidden="true" /> : <ArrowDownRight size={15} aria-hidden="true" />)}<span className="sr">{t(up ? 'went_up' : 'went_down')}</span><bdi dir="ltr">{Math.min(999, Math.abs(pct))}%</bdi></span>
}

/**
 * A sortable table that turns into a list on phones. Columns are
 * { k, label, cell, sort, end, m }, where m is where the cell goes on a phone: main, side, sub, wide or no.
 */
export function Table({ cols, rows, onRow, limit = 60, start = null }) {
  const { t } = useApp(), [by, setBy] = useState(start), [max, setMax] = useState(limit)
  const shown = cols.filter(Boolean), col = by && shown.find(c => c.k === by.k)
  const list = col ? [...rows].sort((a, b) => { const x = col.sort(a), y = col.sort(b); return (typeof x === 'string' ? x.localeCompare(y, 'ar') : x - y) * by.dir }) : rows
  return <><table className="table"><thead><tr>{shown.map(c => <th key={c.k} className={c.end ? 'end' : ''} aria-sort={by?.k === c.k ? by.dir > 0 ? 'ascending' : 'descending' : undefined}>{c.sort ? <button type="button" onClick={() => setBy(b => b?.k === c.k ? { k: c.k, dir: -b.dir } : { k: c.k, dir: c.end ? -1 : 1 })}>{c.label}{by?.k === c.k && (by.dir > 0 ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}</button> : c.label}</th>)}</tr></thead>
    <tbody>{list.slice(0, max).map(r => <tr key={r.id} className={onRow ? 'tap' : ''} onClick={onRow ? () => onRow(r) : undefined}>{shown.map((c, i) => <td key={c.k} data-m={c.m || 'no'} className={c.end ? 'end' : ''}>{c.cell(r, i === 0 && onRow ? kids => <button type="button" className="rowopen" onClick={e => { e.stopPropagation(); onRow(r) }}>{kids}</button> : k => <b>{k}</b>)}</td>)}</tr>)}</tbody></table>
    {list.length > max && <Btn kind="quiet center" onClick={() => setMax(m => m + limit)}>{t('show_more', { n: list.length - max })}</Btn>}</>
}
/** Runs a page action asked for in the address, like /products?new=1, then tidies the address. */
export function useAsk(actions) {
  const [sp, set] = useSearchParams()
  useEffect(() => {
    const k = Object.keys(actions).find(x => sp.has(x))
    if (k) { actions[k](sp.get(k), sp); set({}, { replace: true }) }
  }, [sp])
}

export const today = (back = 0) => new Date(Date.now() + 3 * 3600e3 - back * 86400e3).toISOString().slice(0, 10)
export const useRange = (start = 0) => { const [sp] = useSearchParams(); return useState(() => sp.get('from') ? { from: sp.get('from'), to: sp.get('to') || sp.get('from') } : { from: today(start), to: today() }) }
/** Give `first`, the day of the first sale, to offer all time too. */
export function Range({ value, onChange, first }) {
  const { t } = useApp(), d = today()
  const sets = [['today', d, d], ['yesterday', today(1), today(1)], ...(first !== undefined ? [['all_time', first || d, d, true]] : []), ['week', today(6), d], ['month', d.slice(0, 8) + '01', d]], setDay = (k, day) => day && onChange({ from: value.from, to: value.to, [k]: day })
  return <div className="range"><div className="chips">{sets.map(([k, from, to, all]) => <button key={k} type="button" className="chip" aria-pressed={all || value.all ? !!all && !!value.all : value.from === from && value.to === to} onClick={() => onChange(all ? { from, to, all } : { from, to })}>{t(k)}</button>)}</div>
    <div className="dates"><input aria-label={t('from')} type="date" value={value.from} max={value.to} onChange={e => setDay('from', e.target.value)} /><span>{t('to')}</span><input aria-label={t('to')} type="date" value={value.to} min={value.from} onChange={e => setDay('to', e.target.value)} /></div></div>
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
    {!!found.length && <ul className="results">{found.map(p => <li key={p.id}><button type="button" onClick={() => { setQ(''); onPick(p) }}><span className="who"><Thumb p={p} size={36} /><span>{nm(p)}</span></span><b>{iqd(p.price)}</b></button></li>)}</ul>}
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
