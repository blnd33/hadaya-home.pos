import { useState } from 'react'
import { useApp, useLoad, money } from '../store.jsx'
import { Page, Range, useRange, Loading } from '../ui.jsx'

export default function Reports() {
  const { t, iqd, nm, when } = useApp(), [r, setR] = useRange(6), l = useLoad(`/reports?from=${r.from}&to=${r.to}`), d = l.data
  const list = (title, rows) => <section className="card"><h2>{title}</h2>{!rows.length ? <p className="muted">{t('none_found')}</p> : <ul className="bars-list">{rows.map(([name, value, extra], i) => <li key={i}><span>{name}{extra && <small className="muted"> {extra}</small>}</span><b>{money(value)}</b><i style={{ inlineSize: `${Math.max(0, value) / Math.max(1, ...rows.map(x => x[1])) * 100}%` }} /></li>)}</ul>}</section>
  return <Page title={t('reports')}><Range value={r} onChange={setR} />{!d ? <Loading of={l} /> : <>
    <section className="ledger card"><div className="lead"><span>{t('net_sales')}</span><strong>{iqd(d.summary.net)}</strong></div>
      <dl className="sums"><dt>{t('goods_cost')}</dt><dd dir="ltr">{d.summary.cost > 0 && '−'}{money(d.summary.cost)}</dd><dt>{t('expenses')}</dt><dd dir="ltr">{d.summary.expenses > 0 && '−'}{money(d.summary.expenses)}</dd><dt className="strong">{t('profit')}</dt><dd className="strong"><bdi>{iqd(d.summary.profit)}</bdi></dd></dl>
      <dl className="sums"><dt>{t('sale_count')}</dt><dd>{money(d.summary.count)}</dd><dt>{t('refunded')}</dt><dd>{money(d.summary.refunds)}</dd>{!!d.summary.flagged && <><dt>{t('review')}</dt><dd>{d.summary.flagged}</dd></>}</dl>
      {d.summary.unknown_cost > 0 && <p className="notice">{t('profit_note', { x: iqd(d.summary.unknown_cost) })}</p>}</section>
    {d.days.length > 1 && <Days days={d.days} />}
    <div className="reportgrid">{list(t('top_products'), d.products.map(p => [nm(p), p.net, `× ${p.qty}`]))}{list(t('by_category'), d.categories.map(c => [nm(c) || t('uncategorized'), c.net]))}
      {list(t('by_method'), ['cash', 'card', 'credit'].map(k => [t(k), d.summary[k]]).filter(x => x[1]))}{list(t('by_cashier'), d.cashiers.map(c => [c.name, c.total, `× ${c.count}`]))}{d.expenses.length > 0 && list(t('expenses'), d.expenses.map(e => [e.category, e.total]))}
      <section className="card"><h2>{t('stock')}</h2><dl className="sums"><dt>{t('stock_value')}</dt><dd>{money(d.stock.at_price)}</dd><dt>{t('stock_cost')}</dt><dd>{money(d.stock.at_cost)}</dd><dt>{t('low')}</dt><dd>{d.stock.low}</dd></dl></section></div></>}
  </Page>
}
const step = max => { const p = 10 ** Math.floor(Math.log10(max || 1)); return [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10].map(m => m * p).find(s => s * 4 >= max) }
function Days({ days }) {
  const { t, iqd, lang } = useApp(), [at, setAt] = useState(null)
  const W = 720, H = 220, L = 52, B = 26, T = 10, max = Math.max(1000, ...days.map(d => d.net)), s = step(max), top = s * 4, slot = (W - L) / days.length, bw = Math.min(36, slot - 2), y = v => T + (H - T - B) * (1 - Math.max(0, v) / top)
  const name = d => new Date(d + 'T00:00Z').toLocaleDateString(lang === 'ar' ? 'ar-IQ-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }), every = Math.ceil(days.length / 8), h = at != null && days[at]
  const short = v => v >= 1e6 ? `${+(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `${+(v / 1e3).toFixed(1)}K` : v
  return <section className="card"><h2>{t('by_day')}</h2><p className="tip" aria-live="polite">{h ? <>{name(h.day)}: <b>{iqd(h.net)}</b></> : ' '}</p>
    <svg className="chart" dir="ltr" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('by_day')} onPointerLeave={() => setAt(null)}>
      {[0, 1, 2, 3, 4].map(i => <g key={i}><line x1={L} x2={W} y1={y(s * i)} y2={y(s * i)} className={i ? 'grid' : 'base'} /><text x={L - 8} y={y(s * i) + 4} textAnchor="end">{short(s * i)}</text></g>)}
      {days.map((d, i) => { const x = L + slot * i + (slot - bw) / 2, h = y(0) - y(d.net), r = Math.min(4, h, bw / 2); return <g key={d.day} onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)}><rect x={L + slot * i} y={T} width={slot} height={H - T} fill="transparent" />{h > 0 && <path className={at === i ? 'on' : ''} d={`M${x} ${y(0)}v${-(h - r)}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`} />}{i % every === 0 && <text x={x + bw / 2} y={H - 6} textAnchor="middle">{name(d.day)}</text>}</g> })}
    </svg>
    <details><summary>{t('as_table')}</summary><table><thead><tr><th>{t('day')}</th><th>{t('net_sales')}</th></tr></thead><tbody>{days.map(d => <tr key={d.day}><td>{name(d.day)}</td><td>{money(d.net)}</td></tr>)}</tbody></table></details></section>
}
