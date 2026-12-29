import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ShoppingBag, PackagePlus, Truck, Banknote, Barcode, ChevronLeft, PackageX, PackageMinus, TriangleAlert, CircleDollarSign, Wallet, CircleCheck } from 'lucide-react'
import { useApp, useLoad, money } from '../store.jsx'
import { Page, Panel, Range, useRange, Loading, Thumb, Delta, Table, today } from '../ui.jsx'
import { canSpend } from './Money.jsx'
import { Trend, Bars, Mix, PAID, useDayName, useHourName } from '../charts.jsx'

export default function Dashboard() {
  const { t, can, catalog } = useApp(), [r, setR] = useRange(), l = useLoad(`/dashboard?from=${r.from}&to=${r.to}`, { keep: true }), d = l.data
  useEffect(() => { l.reload() }, [catalog.at]) // new sales arrive with every background refresh
  const quick = [['/sell', 'new_sale', ShoppingBag, 'sell.view'], ['/products?new=1', 'add_product', PackagePlus, 'products.add'], ['/stock?receive=1', 'receive', Truck, 'stock.receive'], ['/expenses?new=1', 'add_expense', Banknote, 'expenses.add', canSpend(can)], ['/labels', 'labels', Barcode, 'products.labels']].filter(q => can(q[3]) && q[4] !== false)
  return <Page title={t('dashboard')} className="dash" actions={<Range value={r} onChange={setR} />}>
    {!d || l.stale ? <Loading of={l} /> : <div className={`dashgrid ${l.busy ? 'busy' : ''}`} aria-busy={l.busy}>
      <Headline d={d} r={r} />
      <Numbers d={d} />
      {!!quick.length && <nav className="quick" aria-label={t('more')}>{quick.map(([to, k, I]) => <Link key={to} to={to}><I size={22} aria-hidden="true" /><span>{t(k)}</span></Link>)}</nav>}
      <div className="col main">
        <Best d={d} />
        {d.recent && <Recent d={d} />}
        <div className="pair">
          {d.categories.length > 0 && <Categories d={d} />}
          {d.cashiers?.length > 0 && <Panel title={t('team')}><Bars rows={d.cashiers.map(c => [c.id, c.name, c.total, t('n_sales', { n: c.count })])} /></Panel>}
        </div>
      </div>
      <div className="col">
        <Attention d={d} r={r} />
        <Panel title={t('by_method')} className="mixp">{d.now.count ? <Mix sums={d.now} /> : <p className="muted">{t('no_sales_yet')}</p>}</Panel>
        {d.drawers && <Panel title={t('open_drawers')} link={<Link to="/drawer">{t('see_all')}</Link>}>{!d.drawers.length ? <p className="muted">{t('no_drawers')}</p> : <ul>{d.drawers.map(s => <li key={s.id}><Link to="/drawer" className="lines-link"><Wallet size={22} aria-hidden="true" /><span><b>{s.cashier}</b><Since at={s.opened_at} /></span><b className="num">{money(s.expected)}</b></Link></li>)}</ul>}</Panel>}
        {d.debts && <Panel title={t('top_debts')} link={d.debts.count > 0 && <Link to="/customers">{t('see_all')}</Link>}>{!d.debts.count ? <p className="muted">{t('no_debts')}</p> : <><div className="due"><span>{t('debt_count', { n: d.debts.count })}</span><strong className="num">{money(d.debts.total)}</strong></div><ul>{d.debts.people.map(c => <li key={c.id}><Link to={`/customers?open=${c.id}`} className="lines-link"><span><b>{c.name}</b><small><bdi>{c.phone}</bdi></small></span><b className="num">{money(c.balance)}</b></Link></li>)}</ul></>}</Panel>}
        {d.low && <Panel title={t('running_low')} link={<Link to="/stock">{t('see_all')}</Link>}>{!d.low.length ? <p className="muted">{t('nothing_low')}</p> : <ul>{d.low.map(p => <li key={p.id}><Link to={`/stock?open=${p.id}`} className="lines-link"><Thumb p={p} size={38} /><Name p={p} /><b className={`num ${p.stock <= 0 ? 'out' : 'low'}`}>{p.stock <= 0 ? t('out') : t('left_n', { n: p.stock })}</b></Link></li>)}</ul>}</Panel>}
      </div>
    </div>}
  </Page>
}
const Name = ({ p }) => { const { nm } = useApp(); return <span><b>{nm(p)}</b></span> }
const Since = ({ at }) => { const { t, when } = useApp(); return <small>{t('opened')} {when(at)}</small> }

/** The gift box: the lid carries the day's total, the box holds the line of how it was earned. */
function Headline({ d, r }) {
  const { t, iqd } = useApp(), hour = useHourName(), day = useDayName(), by = d.trend.by, live = r.to === today()
  const nowHour = new Date(Date.now() + 3 * 3600e3).getUTCHours()
  let labels = d.trend.labels, now = d.trend.now, before = d.trend.before
  if (by === 'hour') {
    // Show the shop's working hours, and stop the line at the present.
    const used = labels.filter(h => now[h] || before[h]), a = Math.min(9, ...used), z = Math.max(21, ...used)
    now = now.map((v, h) => live && h > nowHour ? null : v)
    labels = labels.slice(a, z + 1); now = now.slice(a, z + 1); before = before.slice(a, z + 1)
  }
  const against = by === 'day' ? t('vs_before') : t(live ? 'vs_yesterday' : 'vs_day'), names = labels.map(by === 'hour' ? hour : day)
  return <section className="giftbox" aria-label={t('net_sales')}>
    <div className="lid"><h2>{t(d.own ? 'my_sales' : 'net_sales')}</h2><strong>{iqd(d.now.net)}</strong></div>
    <div className="box"><div className="boxhead"><p>{d.before.net > 0 && <Delta now={d.now.net} before={d.before.net} />} <span className="muted">{against}</span></p><div className="keys"><span><i />{t('this_period')}</span><span><i className="past" />{t('last_period')}</span></div></div>
      <Trend labels={names} now={now} before={before} title={t('net_sales')} />
      <details><summary>{t('as_table')}</summary><table className="table keep"><thead><tr><th>{t(by === 'hour' ? 'hour' : 'day')}</th><th className="end">{t('this_period')}</th><th className="end">{t('last_period')}</th></tr></thead><tbody>{names.map((x, i) => <tr key={i}><td>{x}</td><td className="end">{now[i] == null ? '' : money(now[i])}</td><td className="end">{money(before[i])}</td></tr>)}</tbody></table></details></div>
  </section>
}
function Numbers({ d }) {
  const { t } = useApp(), n = d.now, b = d.before, avg = x => x.count ? Math.round(x.gross / x.count) : 0
  const rows = [['sale_count', n.count, b.count], ['pieces_sold', n.pieces, b.pieces], ['average', avg(n), avg(b)], ['discounts', n.discount, b.discount, 1], ['refunded', n.refunds, b.refunds, 1], 'expenses' in n && ['expenses', n.expenses, b.expenses, 1], 'profit' in n && ['profit', n.profit, b.profit]].filter(Boolean)
  return <Panel title={t('numbers')} className="numbers"><dl>{rows.map(([k, v, was, bad]) => <div key={k} className={k === 'profit' ? 'total' : ''}><dt>{t(k)}</dt><dd><Delta now={v} before={was} bad={bad} /><b className={`num ${k === 'profit' && v < 0 ? 'out' : ''}`} dir="ltr">{v < 0 && '−'}{money(Math.abs(v))}</b></dd></div>)}</dl>
    {n.unknown_cost > 0 && <p className="muted small">{t('profit_note', { x: money(n.unknown_cost) })}</p>}</Panel>
}
function Best({ d }) {
  const { t, nm } = useApp(), max = Math.max(1, ...d.top.map(p => p.net))
  return <Panel title={t('top_products')} className="best">{!d.top.length ? <p className="muted">{t('no_sales_yet')}</p> : <ol className="bestlist">{d.top.map(p => <li key={p.id}><Thumb p={p} size={48} /><div><b>{nm(p)}</b><i style={{ '--w': `${p.net / max * 100}%` }} /></div><span className="num">{t('n_pieces', { n: p.qty })}</span><b className="num">{money(p.net)}</b></li>)}</ol>}</Panel>
}
function Attention({ d, r }) {
  const { t, can } = useApp(), a = d.alerts, old = d.drawers?.find(s => new Date(s.opened_at).getTime() + 3 * 3600e3 < Date.parse(today()))
  const rows = [
    a.flagged > 0 && can('sales.view') && [`/sales?review=1&from=${r.from}&to=${r.to}`, TriangleAlert, t('a_flagged'), a.flagged], old && ['/drawer', Wallet, t('a_old_drawer', { x: old.cashier })],
    a.low > 0 && can('stock.view') && ['/stock?show=low', PackageMinus, t('a_low'), a.low], a.out > 0 && can('stock.view') && ['/stock?show=out', PackageX, t('a_out'), a.out],
    a.no_cost > 0 && can('products.view') && ['/products?show=no_cost', CircleDollarSign, t('a_no_cost'), a.no_cost]].filter(Boolean)
  return <Panel title={t('attention')} className="attention">{!rows.length ? <p className="allgood"><CircleCheck size={24} aria-hidden="true" />{t('all_good')}</p> : <ul>{rows.map(([to, I, text, n]) => <li key={to}><Link to={to} className="lines-link"><I size={22} aria-hidden="true" /><span>{text}</span>{n > 0 && <b className="num">{n}</b>}<ChevronLeft size={18} className="chev" aria-hidden="true" /></Link></li>)}</ul>}</Panel>
}
export const PaidTags = ({ s }) => { const { t } = useApp(); return <span className="tags">{Object.entries(PAID).map(([k, I]) => s[k] > 0 && <span key={k} className={`tag ${k === 'credit' ? 'debt' : k}`}><I size={14} aria-hidden="true" />{t(k)}</span>)}</span> }
function Recent({ d }) {
  const { t, when } = useApp(), first = d.recent.at(-1), since = first && new Date(new Date(first.created_at).getTime() + 3 * 3600e3).toISOString().slice(0, 10)
  return <Panel flush title={t('recent_sales')} link={<Link to={since ? `/sales?from=${since}&to=${today()}` : '/sales'}>{t('see_all')}</Link>} className="recent">{!d.recent.length ? <p className="muted pad">{t('no_sales_yet')}</p> : <Table rows={d.recent} cols={[
    { k: 'id', label: t('receipt_no'), m: 'main', cell: s => <span className="who"><span><Link to={`/sales?open=${s.id}`}><b><bdi>#{s.id}</bdi></b></Link><small className="onphone">{when(s.created_at)}</small></span></span> },
    { k: 'at', label: t('time'), cell: s => when(s.created_at) },
    !d.own && { k: 'who', label: t('cashier'), cell: s => <bdi>{s.cashier}</bdi> },
    { k: 'pcs', label: t('qty'), cell: s => s.pieces },
    { k: 'pay', label: t('by_method'), m: 'sub', cell: s => <PaidTags s={s} /> },
    { k: 'sum', label: t('total'), end: true, m: 'side', cell: s => <span className="strong num">{money(s.total)}</span> }]} />}</Panel>
}
function Categories({ d }) {
  const { t, nm } = useApp(), top = d.categories.slice(0, 6), rest = d.categories.slice(6)
  return <Panel title={t('by_category')}><Bars rows={[...top.map(c => [c.id ?? 'none', nm(c) || t('uncategorized'), c.net]), ...(rest.length ? [['rest', t('other_cats'), rest.reduce((a, c) => a + c.net, 0)]] : [])]} /></Panel>
}
