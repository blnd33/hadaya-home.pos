import { useEffect, useRef, useState } from 'react'
import { Banknote, CreditCard, NotebookPen } from 'lucide-react'
import { useApp, money } from './store.jsx'

// Chart axes run left to right; this keeps an Arabic name's own order inside them.
const rtl = s => `\u2067${s}\u2069`

export const short = v => { const a = Math.abs(v), s = v < 0 ? '−' : ''; return a >= 1e6 ? `${s}${+(a / 1e6).toFixed(2)}M` : a >= 1e3 ? `${s}${+(a / 1e3).toFixed(1)}K` : String(v) }
/** A round step so four gridlines cover the largest value. */
const step = max => { const p = 10 ** Math.floor(Math.log10(max || 1)); return [.25, .5, .75, 1, 1.5, 2, 2.5].map(m => m * p).find(s => s * 4 >= max) || p * 2.5 }
function useWidth() {
  const ref = useRef(), [w, setW] = useState(600)
  useEffect(() => { const o = new ResizeObserver(([e]) => setW(Math.max(240, e.contentRect.width))); o.observe(ref.current); return () => o.disconnect() }, [])
  return [ref, w]
}
export const useDayName = () => { const { lang } = useApp(); return d => { const s = new Date(d + 'T00:00Z').toLocaleDateString(lang === 'ar' ? 'ar-IQ-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }); return lang === 'ar' ? rtl(s) : s } }
export const useHourName = () => { const { lang } = useApp(); return h => lang === 'ar' ? rtl(`${h % 12 || 12} ${h < 12 ? 'ص' : 'م'}`) : `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}` }

/** Net sales over time against the earlier period. `now` holds null for time that has not come yet. */
export function Trend({ labels, now, before, height = 230, title }) {
  const { t, iqd } = useApp(), [ref, W] = useWidth(), [at, setAt] = useState(null)
  const L = 46, R = 10, T = 12, B = 26, H = height, n = labels.length, all = [...now, ...(before || [])].filter(v => v != null)
  const s = step(Math.max(1000, ...all)), top = s * 4, low = Math.min(0, ...all), y = v => T + (H - T - B) * (1 - (v - low) / (top - low)), x = i => n === 1 ? (L + W - R) / 2 : L + (W - L - R) * i / (n - 1)
  const path = vals => vals.map((v, i) => v == null ? '' : `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('')
  const last = now.findLastIndex(v => v != null), every = Math.ceil(n / Math.max(2, Math.floor((W - L) / 104)))
  const move = e => { const b = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(n - 1, Math.round((e.clientX - b.left - L) / ((W - L - R) / Math.max(1, n - 1)))))) }
  const keys = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); setAt(a => Math.max(0, Math.min(n - 1, (a ?? last) + d))) } if (e.key === 'Escape') setAt(null) }
  return <div className="trend" ref={ref} dir="ltr">
    <svg height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} tabIndex="0" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} onKeyDown={keys} onBlur={() => setAt(null)}>
      {[0, 1, 2, 3, 4].map(i => <g key={i}><line x1={L} x2={W - R} y1={y(s * i)} y2={y(s * i)} className={i ? 'grid' : 'base'} /><text className="chart-text" x={L - 8} y={y(s * i) + 4} textAnchor="end">{short(s * i)}</text></g>)}
      {labels.map((l, i) => i % every === 0 && <text key={i} className="chart-text" x={x(i)} y={H - 6} textAnchor={n > 1 && i === 0 ? 'start' : i === n - 1 && n > 1 ? 'end' : 'middle'}>{l}</text>)}
      {before && <path className="tpast" d={path(before)} />}
      {last > 0 && <path className="tarea" d={`${path(now)}L${x(last)} ${y(0)}L${x(0)} ${y(0)}Z`} />}
      <path className="tline" d={path(now)} />
      {at != null && <line className="cross" x1={x(at)} x2={x(at)} y1={T} y2={H - B} />}
      {last >= 0 && at == null && <circle className="tdot" cx={x(last)} cy={y(now[last])} r="5.5" />}
      {at != null && now[at] != null && <circle className="tdot" cx={x(at)} cy={y(now[at])} r="5.5" />}
    </svg>
    {at != null && <div className="tooltip" role="status" dir="auto" style={{ left: `clamp(80px, ${x(at)}px, calc(100% - 80px))`, transform: 'translateX(-50%)' }}>{labels[at]}<br />{now[at] != null && <><b>{iqd(now[at])}</b><br /></>}{before && <>{t('last_period')}: {iqd(before[at] || 0)}</>}</div>}
  </div>
}

/** One bar per slot, for the busiest hours. */
export function Columns({ labels, values, height = 190, title }) {
  const { iqd } = useApp(), [ref, W] = useWidth(), [at, setAt] = useState(null)
  const L = 46, T = 12, B = 26, H = height, s = step(Math.max(1000, ...values)), y = v => T + (H - T - B) * (1 - Math.max(0, v) / (s * 4)), slot = (W - L) / values.length, bw = Math.min(34, slot - 3), best = values.indexOf(Math.max(...values)), every = Math.ceil(values.length / Math.max(2, Math.floor((W - L) / 52)))
  return <div className="trend cols" ref={ref} dir="ltr"><svg height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} onPointerLeave={() => setAt(null)}>
    {[0, 2, 4].map(i => <g key={i}><line x1={L} x2={W} y1={y(s * i)} y2={y(s * i)} className={i ? 'grid' : 'base'} /><text className="chart-text" x={L - 8} y={y(s * i) + 4} textAnchor="end">{short(s * i)}</text></g>)}
    {values.map((v, i) => { const x = L + slot * i + (slot - bw) / 2, h = y(0) - y(v), r = Math.min(4, h, bw / 2); return <g key={i} onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)}><rect x={L + slot * i} y={T} width={slot} height={H - T} fill="transparent" />{h > 0 && <path className={`colbar ${at === i ? 'on' : at == null && i === best ? '' : 'rest'}`} d={`M${x} ${y(0)}v${-(h - r)}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`} />}{i % every === 0 && <text className="chart-text" x={x + bw / 2} y={H - 6} textAnchor="middle">{labels[i]}</text>}</g> })}
  </svg>{at != null && <div className="tooltip" dir="auto" style={{ left: `clamp(70px, ${L + slot * (at + .5)}px, calc(100% - 70px))`, transform: 'translateX(-50%)' }}>{labels[at]}<br /><b>{iqd(values[at])}</b></div>}</div>
}

/** Rows of [key, name, value, note]; the bar shows each value against the largest. Past `limit`, the rest open on request. */
export function Bars({ rows, limit = Infinity }) {
  const { t } = useApp(), [all, setAll] = useState(false), max = Math.max(1, ...rows.map(r => r[2])), shown = all ? rows : rows.slice(0, limit)
  return <><ul className="bars-list">{shown.map(([k, name, value, note]) => <li key={k}><span>{name}{note && <small className="muted"> {note}</small>}</span><b className="num">{money(value)}</b><i style={{ '--w': `${Math.max(0, value) / max * 100}%` }} /></li>)}</ul>{shown.length < rows.length && <button type="button" className="textbtn" onClick={() => setAll(true)}>{t('show_more', { n: rows.length - shown.length })}</button>}</>
}

export const PAID = { cash: Banknote, card: CreditCard, credit: NotebookPen }
/** How people paid: one bar split in three, with every part named below it. */
export function Mix({ sums }) {
  const { t } = useApp(), all = Math.max(1, sums.cash + sums.card + sums.credit)
  return <><div className="mix" aria-hidden="true">{Object.keys(PAID).map(k => sums[k] > 0 && <i key={k} className={`p-${k}`} style={{ '--w': sums[k] }} />)}</div>
    <ul className="mixlist">{Object.entries(PAID).map(([k, I]) => <li key={k}><I size={20} className={`p-${k}`} aria-hidden="true" /><span>{t(k)}</span><b className="num">{money(sums[k])}</b><small className="num">{Math.round(sums[k] / all * 100)}%</small></li>)}</ul></>
}
