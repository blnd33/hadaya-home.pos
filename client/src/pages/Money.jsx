import { useState } from 'react'
import { Plus, HandCoins, Pencil, Search, Phone } from 'lucide-react'
import { useApp, useLoad, money } from '../store.jsx'
import { Btn, Page, Modal, Field, Text, Num, Seg, Check, Empty, Loading, Range, useRange, Panel, Figures, Table, useAsk, PinPad } from '../ui.jsx'
import { Bars } from '../charts.jsx'
import { post, put, del } from '../api.js'

export function Customers() {
  const { t, catalog, iqd, can } = useApp(), all = catalog.customers, [q, setQ] = useState(''), [owing, setOwing] = useState(false), [id, setId] = useState(null), [form, setForm] = useState(null)
  useAsk({ open: v => setId(Number(v)), new: () => can('customers.add') && setForm({}) })
  const list = all.filter(c => (!owing || c.balance > 0) && `${c.name} ${c.phone}`.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => b.balance - a.balance), debt = all.reduce((a, c) => a + Math.max(0, c.balance), 0), open = all.find(c => c.id === id)
  return <Page title={t('customers')} actions={can('customers.add') && <Btn icon={Plus} onClick={() => setForm({})}>{t('add_customer')}</Btn>}>
    {!all.length ? <Empty>{t('none_customers')}</Empty> : <><Figures items={[[t('total_debt'), <span className={debt ? 'low' : ''}>{iqd(debt)}</span>], [t('owing_n'), money(all.filter(c => c.balance > 0).length)], [t('customers_n'), money(all.length)]]} />
      <div className="toolbar"><div className="search plainsearch"><Search size={20} aria-hidden="true" /><Text type="search" value={q} onChange={setQ} placeholder={t('customer_search')} aria-label={t('customer_search')} /></div><div className="chips"><button type="button" className="chip" aria-pressed={!owing} onClick={() => setOwing(false)}>{t('all')}</button><button type="button" className="chip" aria-pressed={owing} onClick={() => setOwing(true)}>{t('owing_n')}</button></div></div>
      {!list.length ? <Empty>{t('none_found')}</Empty> : <div className="panel flush"><Table rows={list} onRow={c => setId(c.id)} cols={[
        { k: 'name', label: t('name'), m: 'main', sort: c => c.name, cell: (c, open) => <span className="who"><span>{open(<bdi>{c.name}</bdi>)}<small className="onphone"><bdi>{c.phone}</bdi></small></span></span> },
        { k: 'phone', label: t('phone'), cell: c => <bdi>{c.phone}</bdi> },
        { k: 'note', label: t('note'), cell: c => <bdi>{c.note}</bdi> },
        { k: 'owes', label: t('owes'), end: true, m: 'side', sort: c => c.balance, cell: c => c.balance ? <span className={`strong num ${c.balance > 0 ? 'low' : 'good'}`}><bdi dir="ltr">{money(c.balance)}</bdi></span> : <span className="muted">0</span> }]} /></div>}</>}
    {open && <Customer c={open} onClose={() => setId(null)} onEdit={setForm} />}{form && <CustomerForm start={form} onClose={() => setForm(null)} onGone={() => { setForm(null); setId(null) }} />}
  </Page>
}
function CustomerForm({ start, onClose, onGone }) {
  const { t, fail, refresh, can } = useApp(), [f, setF] = useState(start), on = k => v => setF({ ...f, [k]: v })
  const run = async (fn, end) => { try { await fn(); await refresh(); end() } catch (e) { fail(e) } }
  return <Modal title={t(f.id ? 'edit' : 'add_customer')} onClose={onClose} foot={<>{f.id && can('customers.delete') && !f.balance && <Btn kind="quiet danger" onClick={() => confirm(t('delete_ask')) && run(() => del(`/customers/${f.id}`), onGone)}>{t('delete')}</Btn>}<Btn onClick={() => run(() => f.id ? put(`/customers/${f.id}`, f) : post('/customers', f), onClose)}>{t('save')}</Btn></>}>
    <Field label={t('name')}><Text data-first value={f.name} onChange={on('name')} /></Field><Field label={t('phone')}><Text dir="ltr" inputMode="tel" value={f.phone} onChange={on('phone')} /></Field><Field label={t('note')}><Text value={f.note} onChange={on('note')} /></Field></Modal>
}
function Customer({ c, onClose, onEdit }) {
  const { t, iqd, when, fail, say, refresh, can } = useApp(), led = useLoad(`/customers/${c.id}/ledger`), [amount, setAmount] = useState(''), [method, setMethod] = useState('cash'), [busy, setBusy] = useState(false)
  const pay = async () => { setBusy(true); try { await post(`/customers/${c.id}/pay`, { amount, method }); setAmount(''); await refresh(); led.reload(); say(t('saved')) } catch (e) { fail(e) } setBusy(false) }
  return <Modal side title={c.name} onClose={onClose} foot={(can('customers.edit') || c.phone) && <>{c.phone && <a className="btn quiet" href={`tel:${c.phone}`}><Phone size={18} aria-hidden="true" /><span>{t('call')}</span></a>}{can('customers.edit') && <Btn kind="quiet" icon={Pencil} onClick={() => onEdit(c)}>{t('edit')}</Btn>}</>}>
    <div className="due"><span>{t('owes')}</span><strong>{iqd(c.balance)}</strong></div>
    {c.balance > 0 && can('customers.pay') && <><div className="form"><Field label={t('amount')}><Num value={amount} onChange={v => setAmount(v === '' ? '' : Math.min(v, c.balance))} /></Field><div className="field"><span>{t('pay_how')}</span><Seg label={t('pay_how')} value={method} onChange={setMethod} options={[['cash', t('cash')], ['card', t('card')]]} /></div></div><div className="payrow"><Btn kind="quiet" onClick={() => setAmount(c.balance)}>{t('all_debt')}</Btn><Btn kind="money" icon={HandCoins} busy={busy} disabled={!amount} onClick={pay}>{t('take_payment')}</Btn></div></>}
    <h3>{t('ledger')}</h3>{!led.data ? <Loading of={led} /> : <ul className="plain">{led.data.map((x, i) => <li key={i}><span>{t('kind_' + x.kind)}{x.kind !== 'payment' && <> <bdi>#{x.ref}</bdi></>}<small className="muted block">{when(x.created_at)}</small></span><b dir="ltr" className={x.amount > 0 ? 'low' : 'good'}>{x.amount > 0 ? '+' : '−'}{money(Math.abs(x.amount))}</b></li>)}</ul>}
  </Modal>
}

/** Someone who only spends from their drawer has to be able to open one. */
export const canSpend = can => can('expenses.add') && can('expenses.all', 'drawer.view')
export function Expenses() {
  const { t, iqd, when, can } = useApp(), [r, setR] = useRange(29), adds = canSpend(can), l = useLoad(`/expenses?from=${r.from}&to=${r.to}`), [add, setAdd] = useState(false), kinds = new Map()
  useAsk({ new: () => adds && setAdd(true) })
  l.data?.forEach(e => kinds.set(e.category, (kinds.get(e.category) || 0) + e.amount))
  const rows = [...kinds].sort((a, b) => b[1] - a[1]), sum = rows.reduce((a, k) => a + k[1], 0)
  return <Page title={t('expenses')} actions={adds && <Btn icon={Plus} onClick={() => setAdd(true)}>{t('add_expense')}</Btn>}><Range value={r} onChange={setR} />
    {!l.data ? <Loading of={l} /> : !l.data.length ? <Empty>{t('none_expenses')}</Empty> : <><Figures items={[[t('total'), iqd(sum)], [t('expenses_n'), money(l.data.length)], [t('most_spent'), rows[0][0]]]} />
      <div className="two"><div className="panel flush"><Table rows={l.data} cols={[
        { k: 'kind', label: t('expense_kind'), m: 'main', sort: e => e.category, cell: e => <span className="who"><span><b><bdi>{e.category}</bdi></b><small>{e.note && <bdi>{e.note}</bdi>}</small><small className="onphone">{when(e.created_at)}</small></span></span> },
        { k: 'at', label: t('date'), sort: e => +new Date(e.created_at), cell: e => when(e.created_at) },
        { k: 'who', label: t('by_whom'), sort: e => e.user || '', cell: e => <bdi>{e.user}</bdi> },
        { k: 'from', label: t('paid_from'), m: 'sub', cell: e => <span className="tag">{t(e.shift_id ? 'drawer' : 'outside')}</span> },
        { k: 'sum', label: t('amount'), end: true, m: 'side', sort: e => e.amount, cell: e => <span className="strong num">{money(e.amount)}</span> }]} /></div>
        <Panel title={t('by_kind')}><Bars rows={rows.map(([k, v]) => [k, k, v])} /></Panel></div></>}
    {add && <ExpenseForm kinds={rows.map(k => k[0])} onClose={() => setAdd(false)} onDone={() => { setAdd(false); l.reload() }} />}</Page>
}
function ExpenseForm({ kinds, onClose, onDone }) {
  const { t, can, fail, refresh, catalog } = useApp(), owner = can('expenses.all'), [f, setF] = useState({ amount: '', category: '', note: '', from_drawer: !owner || !!catalog.shift }), [busy, setBusy] = useState(false)
  const save = async () => { setBusy(true); try { await post('/expenses', f); refresh(); onDone() } catch (e) { fail(e); setBusy(false) } }
  return <Modal title={t('add_expense')} onClose={onClose} foot={<Btn busy={busy} onClick={save}>{t('save')}</Btn>}><Field label={t('amount')}><Num data-first value={f.amount} onChange={v => setF({ ...f, amount: v })} /></Field><Field label={t('expense_kind')}><Text list="kinds" value={f.category} onChange={v => setF({ ...f, category: v })} /></Field><datalist id="kinds">{kinds.map(k => <option key={k} value={k} />)}</datalist><Field label={t('note')}><Text value={f.note} onChange={v => setF({ ...f, note: v })} /></Field>{owner && <Check label={t('from_drawer')} value={f.from_drawer} onChange={v => setF({ ...f, from_drawer: v })} />}</Modal>
}

const Sums = ({ s }) => {
  const { t, iqd } = useApp()
  return <dl className="sums">{[['opening_cash', s.opening, 1], ['cash_sales', s.sales, 1], ['debt_paid', s.paid, 1], ['cash_refunds', s.refunds, -1], ['expenses', s.expenses, -1]].map(([k, v, d]) => [<dt key={k}>{t(k)}</dt>, <dd key={k + 1} dir="ltr">{d < 0 && v ? '−' : ''}{money(v)}</dd>])}<dt className="strong">{t('expected')}</dt><dd className="strong">{iqd(s.expected)}</dd><dt>{t('card_sales')}</dt><dd>{money(s.card)}</dd></dl>
}
export function Drawer() {
  const { t, can, when, fail, refresh, user } = useApp(), [ask, setAsk] = useState(null), owner = can('drawer.all'), cur = useLoad('/shifts/current'), past = useLoad(owner ? '/shifts' : null), [n, setN] = useState(''), [end, setEnd] = useState(null), [see, setSee] = useState(null), [busy, setBusy] = useState(false)
  /** Asks for the PIN first when this person has one. A PIN set on another device a moment ago is caught by the server's answer. */
  const act = async (url, pin) => { if (!pin && user.has_pin && user.pin_drawer) return setAsk(url); setBusy(true); try { const r = await post(url, { opening: n, counted: n, pin }); setAsk(null); setEnd(url.endsWith('close') ? r : null); setN(''); await Promise.all([cur.reload(), past.reload(), refresh()]) } catch (e) { if (e.code === 'pin_needed') setAsk(url); else fail(e) } setBusy(false) }
  const diff = d => <b className={`num ${d < 0 ? 'out' : d > 0 ? '' : 'good'}`}>{t(d < 0 ? 'missing' : d > 0 ? 'extra' : 'exact_cash')}{d !== 0 && <> {money(Math.abs(d))}</>}</b>
  if (!cur.data && cur.error) return <Page title={t('drawer')}><Loading of={cur} /></Page>
  const s = cur.data
  return <Page title={t('drawer')}><div className="drawergrid"><section className="panel">
    {s ? <><h2>{t('drawer_open')}</h2><p className="muted">{t('opened')} {when(s.opened_at)}</p><Sums s={s} /><p>{t('close_text')}</p><Field label={t('counted_cash')}><Num value={n} onChange={setN} /></Field><Btn kind="money" busy={busy} disabled={n === ''} onClick={() => act('/shifts/close')}>{t('close_drawer')}</Btn></>
      : <>{end && <div className="due"><span>{t('difference')}</span><strong>{diff(end.difference)}</strong></div>}<h2>{t('open_drawer')}</h2><p>{t('open_text')}</p><Field label={t('opening_cash')}><Num value={n} onChange={setN} /></Field><Btn kind="money" busy={busy} disabled={n === ''} onClick={() => act('/shifts/open')}>{t('open_drawer')}</Btn></>}</section>
    {owner && <Panel flush title={t('past_drawers')}>{!past.data ? <Loading of={past} /> : !past.data.length ? <p className="pad muted">{t('no_drawers')}</p> : <Table rows={past.data} onRow={setSee} cols={[
      { k: 'who', label: t('cashier'), m: 'main', sort: x => x.cashier, cell: (x, open) => <span className="who"><span>{open(<bdi>{x.cashier}</bdi>)}<small>{when(x.opened_at)}</small></span></span> },
      { k: 'exp', label: t('expected'), end: true, sort: x => x.expected, cell: x => money(x.expected) },
      { k: 'n', label: t('counted_cash'), end: true, m: 'side', sort: x => x.counted || 0, cell: x => x.closed_at ? <span className="num">{money(x.counted)}</span> : <span className="tag ok">{t('open_now')}</span> },
      { k: 'diff', label: t('difference'), end: true, m: 'sub', sort: x => x.difference || 0, cell: x => x.closed_at && diff(x.difference) }]} />}</Panel>}</div>
    {ask && <Modal title={t(ask.endsWith('close') ? 'close_drawer' : 'open_drawer')} onClose={() => setAsk(null)}><p>{t('pin_enter')}</p><PinPad label={t('pin_enter')} onDone={pin => act(ask, pin)} /></Modal>}
    {see && <Modal side title={see.cashier} onClose={() => setSee(null)}><p className="muted">{t('opened')} {when(see.opened_at)}{see.closed_at && <><br />{t('closed')} {when(see.closed_at)}</>}</p><Sums s={see} />{see.closed_at && <dl className="sums"><dt>{t('counted_cash')}</dt><dd>{money(see.counted)}</dd><dt className="strong">{t('difference')}</dt><dd>{diff(see.difference)}</dd></dl>}</Modal>}
  </Page>
}
