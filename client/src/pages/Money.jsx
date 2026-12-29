import { useState } from 'react'
import { Plus, HandCoins, Pencil } from 'lucide-react'
import { useApp, useLoad, money } from '../store.jsx'
import { Btn, Page, Modal, Field, Text, Num, Seg, Check, Empty, Loading, Range, useRange } from '../ui.jsx'
import { post, put, del } from '../api.js'

export function Customers() {
  const { t, catalog, iqd } = useApp(), [q, setQ] = useState(''), [id, setId] = useState(null), [form, setForm] = useState(null)
  const list = catalog.customers.filter(c => `${c.name} ${c.phone}`.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => b.balance - a.balance), debt = catalog.customers.reduce((a, c) => a + Math.max(0, c.balance), 0)
  return <Page title={t('customers')} actions={<Btn icon={Plus} onClick={() => setForm({})}>{t('add_customer')}</Btn>}>
    {debt > 0 && <div className="due"><span>{t('total_debt')}</span><strong>{iqd(debt)}</strong></div>}
    {!catalog.customers.length ? <Empty>{t('none_customers')}</Empty> : <><div className="search plainsearch"><Text type="search" value={q} onChange={setQ} placeholder={`${t('name')} / ${t('phone')}`} aria-label={t('name')} /></div>
      <ul className="rows">{list.map(c => <li key={c.id}><button type="button" onClick={() => setId(c.id)}><span className="rmain"><b>{c.name}</b><small><bdi>{c.phone}</bdi></small></span>{c.balance !== 0 && <b className={`amt ${c.balance > 0 ? 'low' : 'good'}`}>{c.balance > 0 && t('owes')} {iqd(c.balance)}</b>}</button></li>)}</ul></>}
    {id && <Customer c={catalog.customers.find(c => c.id === id)} onClose={() => setId(null)} onEdit={setForm} />}{form && <CustomerForm start={form} onClose={() => setForm(null)} onGone={() => { setForm(null); setId(null) }} />}
  </Page>
}
function CustomerForm({ start, onClose, onGone }) {
  const { t, fail, refresh, owner } = useApp(), [f, setF] = useState(start), on = k => v => setF({ ...f, [k]: v })
  const run = async (fn, end) => { try { await fn(); await refresh(); end() } catch (e) { fail(e) } }
  return <Modal title={t(f.id ? 'edit' : 'add_customer')} onClose={onClose} foot={<>{f.id && owner && !f.balance && <Btn kind="quiet danger" onClick={() => confirm(`${t('delete')}?`) && run(() => del(`/customers/${f.id}`), onGone)}>{t('delete')}</Btn>}<Btn onClick={() => run(() => f.id ? put(`/customers/${f.id}`, f) : post('/customers', f), onClose)}>{t('save')}</Btn></>}>
    <Field label={t('name')}><Text data-first value={f.name} onChange={on('name')} /></Field><Field label={t('phone')}><Text dir="ltr" inputMode="tel" value={f.phone} onChange={on('phone')} /></Field><Field label={t('note')}><Text value={f.note} onChange={on('note')} /></Field></Modal>
}
function Customer({ c, onClose, onEdit }) {
  const { t, iqd, when, fail, say, refresh, owner } = useApp(), led = useLoad(`/customers/${c.id}/ledger`), [amount, setAmount] = useState(''), [method, setMethod] = useState('cash'), [busy, setBusy] = useState(false)
  const pay = async () => { setBusy(true); try { await post(`/customers/${c.id}/pay`, { amount, method }); setAmount(''); await refresh(); led.reload(); say(t('saved')) } catch (e) { fail(e) } setBusy(false) }
  return <Modal title={c.name} onClose={onClose} foot={owner && <Btn kind="quiet" icon={Pencil} onClick={() => onEdit(c)}>{t('edit')}</Btn>}>
    <div className="due"><span>{t('owes')}</span><strong>{iqd(c.balance)}</strong></div>
    {c.balance > 0 && <><div className="form"><Field label={t('amount')}><Num value={amount} placeholder={money(c.balance)} onChange={v => setAmount(v === '' ? '' : Math.min(v, c.balance))} /></Field><div className="field"><span>{t('take_payment')}</span><Seg label={t('take_payment')} value={method} onChange={setMethod} options={[['cash', t('cash')], ['card', t('card')]]} /></div></div><Btn kind="money" icon={HandCoins} busy={busy} disabled={!amount} onClick={pay}>{t('take_payment')}</Btn></>}
    <h3>{t('ledger')}</h3>{!led.data ? <Loading of={led} /> : <ul className="plain">{led.data.map((x, i) => <li key={i}><span>{t('kind_' + x.kind)}{x.kind !== 'payment' && <bdi> #{x.ref}</bdi>}<small className="muted block">{when(x.created_at)}</small></span><b dir="ltr" className={x.amount > 0 ? 'low' : 'good'}>{x.amount > 0 ? '+' : '−'}{money(Math.abs(x.amount))}</b></li>)}</ul>}
  </Modal>
}

export function Expenses() {
  const { t, iqd, when } = useApp(), [r, setR] = useRange(29), l = useLoad(`/expenses?from=${r.from}&to=${r.to}`), [add, setAdd] = useState(false)
  return <Page title={t('expenses')} actions={<Btn icon={Plus} onClick={() => setAdd(true)}>{t('add_expense')}</Btn>}><Range value={r} onChange={setR} />
    {!l.data ? <Loading of={l} /> : !l.data.length ? <Empty>{t('none_expenses')}</Empty> : <><div className="due"><span>{t('total')}</span><strong>{iqd(l.data.reduce((a, e) => a + e.amount, 0))}</strong></div><ul className="rows">{l.data.map(e => <li key={e.id}><div className="row"><span className="rmain"><b>{e.category}</b><small>{when(e.created_at)}, <bdi>{e.user}</bdi>{e.note && <>, <bdi>{e.note}</bdi></>}</small></span>{e.shift_id && <span className="tag">{t('drawer')}</span>}<b className="amt">{iqd(e.amount)}</b></div></li>)}</ul></>}
    {add && <ExpenseForm onClose={() => setAdd(false)} onDone={() => { setAdd(false); l.reload() }} />}</Page>
}
function ExpenseForm({ onClose, onDone }) {
  const { t, owner, fail, refresh, catalog } = useApp(), [f, setF] = useState({ amount: '', category: '', note: '', from_drawer: !owner || !!catalog.shift }), [busy, setBusy] = useState(false)
  const save = async () => { setBusy(true); try { await post('/expenses', f); refresh(); onDone() } catch (e) { fail(e); setBusy(false) } }
  return <Modal title={t('add_expense')} onClose={onClose} foot={<Btn busy={busy} onClick={save}>{t('save')}</Btn>}><Field label={t('amount')}><Num data-first value={f.amount} onChange={v => setF({ ...f, amount: v })} /></Field><Field label={t('expense_kind')}><Text value={f.category} onChange={v => setF({ ...f, category: v })} /></Field><Field label={t('note')}><Text value={f.note} onChange={v => setF({ ...f, note: v })} /></Field>{owner && <Check label={t('from_drawer')} value={f.from_drawer} onChange={v => setF({ ...f, from_drawer: v })} />}</Modal>
}

const Sums = ({ s }) => {
  const { t, iqd } = useApp()
  return <dl className="sums">{[['opening_cash', s.opening, 1], ['cash_sales', s.sales, 1], ['debt_paid', s.paid, 1], ['cash_refunds', s.refunds, -1], ['expenses', s.expenses, -1]].map(([k, v, d]) => [<dt key={k}>{t(k)}</dt>, <dd key={k + 1} dir="ltr">{d < 0 && v ? '−' : ''}{money(v)}</dd>])}<dt className="strong">{t('expected')}</dt><dd className="strong">{iqd(s.expected)}</dd><dt>{t('card_sales')}</dt><dd>{money(s.card)}</dd></dl>
}
export function Drawer() {
  const { t, owner, when, iqd, fail, refresh } = useApp(), cur = useLoad('/shifts/current'), past = useLoad(owner ? '/shifts' : null), [n, setN] = useState(''), [end, setEnd] = useState(null), [see, setSee] = useState(null), [busy, setBusy] = useState(false)
  const act = async url => { setBusy(true); try { const r = await post(url, { opening: n, counted: n }); setEnd(url.endsWith('close') ? r : null); setN(''); await Promise.all([cur.reload(), past.reload(), refresh()]) } catch (e) { fail(e) } setBusy(false) }
  const diff = d => <b className={`amt ${d < 0 ? 'out' : d > 0 ? 'low' : 'good'}`} dir="ltr">{d > 0 ? '+' : d < 0 ? '−' : ''}{money(Math.abs(d))}</b>
  if (!cur.data && cur.error) return <Page title={t('drawer')}><Loading of={cur} /></Page>
  const s = cur.data
  return <Page title={t('drawer')}><section className="card narrow">
    {s ? <><p className="muted">{t('opened')} {when(s.opened_at)}</p><Sums s={s} /><p>{t('close_text')}</p><Field label={t('counted_cash')}><Num value={n} onChange={setN} /></Field><Btn kind="money" busy={busy} disabled={n === ''} onClick={() => act('/shifts/close')}>{t('close_drawer')}</Btn></>
      : <>{end && <div className="due"><span>{t('difference')}</span><strong>{diff(end.difference)}</strong></div>}<h2>{t('open_drawer')}</h2><p>{t('open_text')}</p><Field label={t('opening_cash')}><Num value={n} onChange={setN} /></Field><Btn kind="money" busy={busy} disabled={n === ''} onClick={() => act('/shifts/open')}>{t('open_drawer')}</Btn></>}</section>
    {owner && past.data?.length > 0 && <><h2>{t('past_drawers')}</h2><ul className="rows">{past.data.map(x => <li key={x.id}><button type="button" onClick={() => setSee(x)}><span className="rmain"><b>{x.cashier}</b><small>{when(x.opened_at)}</small></span>{x.closed_at ? <><span>{iqd(x.counted)}</span>{diff(x.difference)}</> : <span className="tag">{t('open_now')}</span>}</button></li>)}</ul></>}
    {see && <Modal title={see.cashier} onClose={() => setSee(null)}><p className="muted">{t('opened')} {when(see.opened_at)}{see.closed_at && <><br />{t('closed')} {when(see.closed_at)}</>}</p><Sums s={see} />{see.closed_at && <dl className="sums"><dt>{t('counted_cash')}</dt><dd>{money(see.counted)}</dd><dt className="strong">{t('difference')}</dt><dd>{diff(see.difference)}</dd></dl>}</Modal>}
  </Page>
}
