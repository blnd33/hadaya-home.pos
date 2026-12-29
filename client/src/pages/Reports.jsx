import { useState } from 'react'
import { Link } from 'react-router-dom'
import { TriangleAlert } from 'lucide-react'
import { useApp, useLoad, money } from '../store.jsx'
import { Page, Panel, Range, useRange, Loading, Figures, Table, Seg, Thumb, Empty, today } from '../ui.jsx'
import { Trend, Columns, Bars, Mix, useDayName, useHourName } from '../charts.jsx'

export default function Reports() {
  const { t } = useApp(), [r, setR] = useRange(6), [tab, setTab] = useState('overview'), l = useLoad(`/reports?from=${r.from}&to=${r.to}`, { keep: true }), d = l.data
  return <Page title={t('reports')} actions={<Seg label={t('reports')} value={tab} onChange={setTab} options={[['overview', t('overview')], ['products', t('products')], ...(!d || d.cashiers ? [['team', t('people')]] : [])]} />}><Range value={r} onChange={setR} />
    {!d || l.stale ? <Loading of={l} /> : tab === 'products' ? <Sold d={d} /> : tab === 'team' && d.cashiers ? <Team d={d} /> : <Overview d={d} r={r} />}
  </Page>
}
function Overview({ d, r }) {
  const { t, iqd, nm, can } = useApp(), s = d.summary, dayName = useDayName(), hourName = useHourName(), days = d.days, from = d.hours.findIndex(v => v > 0), to = d.hours.findLastIndex(v => v > 0) + 1, cost = s.profit != null
  return <>
    <Figures items={[[t('net_sales'), iqd(s.net)], [t('sale_count'), money(s.count)], [t('average'), money(s.count ? Math.round(s.gross / s.count) : 0)], [t('pieces_sold'), money(s.pieces)], [t('discounts'), money(s.discount)], [t('refunded'), money(s.refunds)]]} />
    {s.flagged > 0 && can('sales.view') && <Link className="notice" to={`/sales?review=1&from=${r.from}&to=${r.to}`}><TriangleAlert size={18} aria-hidden="true" />{t('a_flagged')}: {s.flagged}</Link>}
    <div className={cost ? 'two' : ''}>
      <Panel title={t(days.length > 1 ? 'by_day' : 'by_hour')}>{!s.count && !s.net ? <p className="muted">{t('no_sales_yet')}</p> : days.length > 1 ? <><Trend title={t('by_day')} labels={days.map(x => dayName(x.day))} now={days.map(x => x.day > today() ? null : x.net)} height={260} />
        <details><summary>{t('as_table')}</summary><table className="table keep"><thead><tr><th>{t('day')}</th><th className="end">{t('net_sales')}</th></tr></thead><tbody>{days.map(x => <tr key={x.day}><td>{dayName(x.day)}</td><td className="end">{money(x.net)}</td></tr>)}</tbody></table></details></> : <Columns title={t('by_hour')} height={260} labels={d.hours.slice(from, to).map((_, i) => hourName(from + i))} values={d.hours.slice(from, to)} />}</Panel>
      {cost && <Panel title={t('result')}><dl className="sums"><dt>{t('net_sales')}</dt><dd>{money(s.net)}</dd><dt>{t('goods_cost')}</dt><dd dir="ltr">{s.cost > 0 && '−'}{money(s.cost)}</dd><dt>{t('expenses')}</dt><dd dir="ltr">{s.expenses > 0 && '−'}{money(s.expenses)}</dd><dt className="strong">{t('profit')}</dt><dd className={`strong ${s.profit < 0 ? 'out' : ''}`}><bdi>{iqd(s.profit)}</bdi></dd>{s.net > 0 && <><dt>{t('margin_pct')}</dt><dd><bdi dir="ltr">{Math.round(s.profit / s.net * 100)}%</bdi></dd></>}</dl>{s.unknown_cost > 0 && <p className="notice">{t('profit_note', { x: iqd(s.unknown_cost) })}</p>}</Panel>}
    </div>
    <div className="three">
      {days.length > 1 && from >= 0 && <Panel title={t('by_hour')}><Columns title={t('by_hour')} labels={d.hours.slice(from, to).map((_, i) => hourName(from + i))} values={d.hours.slice(from, to)} /></Panel>}
      {s.count > 0 && <Panel title={t('by_method')}><Mix sums={s} /></Panel>}
      {d.categories.length > 0 && <Panel title={t('by_category')}><Bars limit={6} rows={d.categories.map(c => [c.id || 0, nm(c) || t('uncategorized'), c.net, `× ${money(c.qty)}`])} /></Panel>}
      {d.expenses?.length > 0 && <Panel title={t('expenses')}><Bars rows={d.expenses.map(e => [e.category, <bdi>{e.category}</bdi>, e.total])} /></Panel>}
      <Panel title={t('stock')}><dl className="sums"><dt>{t('n_products')}</dt><dd>{money(d.stock.products)}</dd><dt>{t('pieces_in_stock')}</dt><dd>{money(d.stock.pieces)}</dd><dt>{t('stock_value')}</dt><dd>{money(d.stock.at_price)}</dd>{can('products.cost') && <><dt>{t('stock_cost')}</dt><dd>{money(d.stock.at_cost)}</dd></>}</dl></Panel>
    </div></>
}
function Sold({ d }) {
  const { t, nm, can } = useApp(), all = Math.max(1, d.summary.net), cost = can('products.cost')
  return !d.products.length ? <Empty>{t('no_sales_yet')}</Empty> : <div className="panel flush"><Table rows={d.products} cols={[
    { k: 'name', label: t('name'), m: 'main', sort: nm, cell: p => <span className="who"><Thumb p={p} /><b>{nm(p)}</b></span> },
    { k: 'qty', label: t('qty_sold'), m: 'sub', sort: p => Number(p.qty), cell: p => t('n_pieces', { n: money(p.qty) }) },
    { k: 'left', label: t('left'), sort: p => p.stock, cell: p => <span className={p.stock <= p.low_stock ? 'low' : ''}>{money(p.stock)}</span> },
    { k: 'share', label: t('share'), end: true, sort: p => p.net, cell: p => `${(p.net / all * 100).toFixed(1)}%` },
    cost && { k: 'profit', label: t('profit'), end: true, sort: p => Number(p.unknown_cost) ? -Infinity : p.net - p.cost, cell: p => Number(p.unknown_cost) ? <span className="tag">{t('no_cost')}</span> : <bdi dir="ltr">{money(p.net - p.cost)}</bdi> },
    { k: 'net', label: t('net_sales'), end: true, m: 'side', sort: p => Number(p.net), cell: p => <span className="strong num">{money(p.net)}</span> }]} /></div>
}
function Team({ d }) {
  const { t } = useApp()
  return !d.cashiers.length ? <Empty>{t('no_sales_yet')}</Empty> : <div className="two"><div className="panel flush"><Table rows={d.cashiers} cols={[
    { k: 'name', label: t('name'), m: 'main', sort: c => c.name, cell: c => <b><bdi>{c.name}</bdi></b> },
    { k: 'n', label: t('sale_count'), m: 'sub', sort: c => c.count, cell: c => t('n_sales', { n: money(c.count) }) },
    { k: 'avg', label: t('average'), end: true, sort: c => c.total / c.count, cell: c => money(Math.round(c.total / c.count)) },
    { k: 'disc', label: t('discounts'), end: true, sort: c => Number(c.discount), cell: c => money(c.discount) },
    { k: 'sum', label: t('total'), end: true, m: 'side', sort: c => Number(c.total), cell: c => <span className="strong num">{money(c.total)}</span> }]} /></div><Panel title={t('share')}><Bars rows={d.cashiers.map(c => [c.id, <bdi>{c.name}</bdi>, c.total])} /></Panel></div>
}
