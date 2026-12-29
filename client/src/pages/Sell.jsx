import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { LayoutGrid } from 'lucide-react'
import { Minus, Plus, Pause, Trash2, UserPlus, Printer, ChevronDown, Layers } from 'lucide-react'
import { useApp, money } from '../store.jsx'
import { Btn, IconBtn, Modal, Field, Text, Num, Seg, ProductSearch, Thumb, CatIcon, Mark, matches, useAsk } from '../ui.jsx'
import { priceCart, changeDue } from '../../../shared/cart.js'
import { printReceipt } from '../print.jsx'
import { post } from '../api.js'

const EMPTY = { lines: [], discount: null, customer_id: null }
const stored = (k, d) => { try { return JSON.parse(localStorage[k]) || d } catch { return d } }
const useStored = (k, d) => { const [v, set] = useState(() => stored(k, d)); useEffect(() => { localStorage[k] = JSON.stringify(v) }, [k, v]); return [v, set] }

export default function Sell() {
  const { t, catalog, nm, iqd, can, user } = useApp()
  const [cart, setCart] = useStored('cart', EMPTY), [held, setHeld] = useStored('held', [])
  const [q, setQ] = useState(''), [cat, setCat] = useState(null), [limit, setLimit] = useState(60)
  const [open, setOpen] = useState(false), [paying, setPaying] = useState(false), [done, setDone] = useState(null), [showHeld, setShowHeld] = useState(false)
  // A product removed from the shop since the cart was filled can't be sold.
  const lines = cart.lines.filter(l => catalog.byId.has(l.product_id))
  const sums = useMemo(() => priceCart({ lines, discount: cart.discount }), [lines, cart.discount])
  const most = can('sell.discount', 'sell.price') ? user.max_discount : 0, over = user.role !== 'admin' && sums.total < lines.reduce((a, l) => a + l.qty * catalog.byId.get(l.product_id).price, 0) * (1 - most / 100)
  const count = lines.reduce((a, l) => a + l.qty, 0)

  const add = p => { setDone(null); setCart(c => { const i = c.lines.findIndex(l => l.product_id === p.id && l.price === p.price && !l.discount); return { ...c, lines: i < 0 ? [...c.lines, { product_id: p.id, qty: 1, price: p.price, discount: 0 }] : c.lines.map((l, n) => n === i ? { ...l, qty: l.qty + 1 } : l) } }) }
  useAsk({ add: id => { const p = catalog.byId.get(Number(id)); if (p) add(p) } })
  const inCart = useMemo(() => { const m = new Map(); lines.forEach(l => m.set(l.product_id, (m.get(l.product_id) || 0) + l.qty)); return m }, [cart.lines])
  const setLine = (i, patch) => setCart(c => ({ ...c, lines: patch ? c.lines.map((l, n) => n === i ? { ...l, ...patch } : l) : c.lines.filter((_, n) => n !== i) }))
  const shown = useMemo(() => catalog.products.filter(p => (!cat || p.category_id === cat) && (!q.trim() || matches(p, q))), [catalog, cat, q])
  useEffect(() => setLimit(60), [cat, q])
  const hold = () => { setHeld(h => [...h, { ...cart, at: Date.now() }]); setCart(EMPTY); setOpen(false) }

  return <div className="sell">
    <section className="shelf">
      <ProductSearch q={q} setQ={setQ} onPick={add} results={false} />
      {!catalog.shift && can('drawer.view') && <Link className="notice" to="/drawer">{t('drawer_closed')}</Link>}
      <div className="catrail" role="group" aria-label={t('categories')}><button type="button" aria-pressed={!cat} onClick={() => setCat(null)}><span className="cat c0" style={{ width: 52, height: 52 }}><LayoutGrid size={24} strokeWidth={1.75} aria-hidden="true" /></span>{t('all')}</button>{catalog.categories.map(c => <button type="button" key={c.id} aria-pressed={cat === c.id} onClick={() => setCat(c.id)}><CatIcon id={c.id} size={52} />{nm(c)}</button>)}</div>
      <div className="tiles">{shown.slice(0, limit).map(p => <button type="button" key={p.id} className={`tile ${inCart.has(p.id) ? 'picked' : ''}`} onClick={() => add(p)}>
        <Thumb p={p} size={96} />{inCart.has(p.id) && <span className="incart">{inCart.get(p.id)}</span>}<span className="tname">{nm(p)}</span><span className="tfoot"><b>{money(p.price)}</b><small className={p.stock <= 0 ? 'out' : p.stock <= p.low_stock ? 'low' : ''}>{p.stock <= 0 ? t('out') : t('left_n', { n: p.stock })}</small></span></button>)}</div>
      {!shown.length && <div className="empty"><p>{t('none_found')}</p></div>}
      {shown.length > limit && <Btn kind="quiet center" icon={ChevronDown} onClick={() => setLimit(l => l + 60)}>{t('more')}</Btn>}
    </section>

    <aside className={`cart ${open ? 'open' : ''}`} aria-label={t('cart')}>
      <div className="lid"><button type="button" className="lidclose" onClick={() => setOpen(false)} aria-label={t('close')}><ChevronDown size={24} /></button><div><span>{t('total')}</span><strong dir="ltr">{money(sums.total)}</strong></div>
        {held.length > 0 && <button type="button" className="heldbtn" onClick={() => setShowHeld(true)} aria-label={t('held')}><Layers size={18} />{held.length}</button>}</div>
      <div className="boxbody">
        {done ? <Sold done={done} onNew={() => { setDone(null); setOpen(false) }} />
          : !lines.length ? <div className="empty"><Mark size={72} /><p>{t('cart_empty')}</p></div>
          : <><ul className="lines">{lines.map((l, i) => <Line key={i} l={l} p={catalog.byId.get(l.product_id)} onChange={x => setLine(cart.lines.indexOf(l), x)} />)}</ul>
            <div className="cartfoot">
              {can('customers.view', 'sell.debt') && <CustomerPick value={cart.customer_id} onChange={v => setCart(c => ({ ...c, customer_id: v }))} />}
              {can('sell.discount') && <Discount value={cart.discount} off={sums.discount} onChange={d => setCart(c => ({ ...c, discount: d }))} />}
              {over && <p className="low">{t('over_limit', { n: most })}</p>}
              <div className="cartbtns"><IconBtn icon={Trash2} label={t('clear')} onClick={() => confirm(t('clear_ask')) && setCart(EMPTY)} /><IconBtn icon={Pause} label={t('hold')} onClick={hold} />
                <Btn kind="money" onClick={() => setPaying(true)}>{t('pay')} {iqd(sums.total)}</Btn></div>
            </div></>}
      </div>
    </aside>
    {!open && count > 0 && <button type="button" className="cartbar" onClick={() => setOpen(true)}><span>{t('cart')} ({count})</span><b>{iqd(sums.total)}</b></button>}
    {paying && <Pay cart={{ ...cart, lines }} sums={sums} setCustomer={v => setCart(c => ({ ...c, customer_id: v }))} onClose={() => setPaying(false)} onDone={r => { setPaying(false); setCart(EMPTY); setDone(r); setOpen(true) }} />}
    {showHeld && <Modal title={t('held')} onClose={() => setShowHeld(false)}><ul className="plain">{held.map((h, i) => <li key={h.at}><button type="button" className="btn wide" onClick={() => { setHeld(x => [...x.filter((_, n) => n !== i), ...(lines.length ? [{ ...cart, at: Date.now() }] : [])]); setCart(h); setDone(null); setShowHeld(false) }}><span>{new Date(h.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}, {h.lines.reduce((a, l) => a + l.qty, 0)} {t('pieces')}</span><b>{iqd(priceCart(h).total)}</b></button></li>)}</ul></Modal>}
  </div>
}

function Line({ l, p, onChange }) {
  const { t, nm, can } = useApp(), [edit, setEdit] = useState(false), [f, setF] = useState(l)
  return <li><button type="button" className="lmain" onClick={() => { setF(l); setEdit(true) }}><span>{nm(p)}</span><small dir="ltr">{money(l.price)}{l.discount ? ` − ${money(l.discount)}` : ''}</small></button>
    <div className="step"><IconBtn icon={l.qty > 1 ? Minus : Trash2} label={l.qty > 1 ? '−1' : t('remove')} onClick={() => onChange(l.qty > 1 ? { qty: l.qty - 1 } : null)} /><b>{l.qty}</b><IconBtn icon={Plus} label="+1" onClick={() => onChange({ qty: l.qty + 1 })} /></div>
    <b className="lsum" dir="ltr">{money(Math.max(0, l.qty * l.price - l.discount))}</b>
    {edit && <Modal title={t('edit_line')} onClose={() => setEdit(false)} foot={<><Btn kind="quiet danger" onClick={() => onChange(null)}>{t('remove')}</Btn><Btn disabled={!f.qty || f.qty > 99999 || f.price === ''} onClick={() => { onChange({ qty: f.qty, price: f.price, discount: Math.min(f.discount || 0, f.qty * f.price) }); setEdit(false) }}>{t('save')}</Btn></>}>
      <p><b>{nm(p)}</b></p><Field label={t('qty')}><Num data-first value={f.qty} onChange={v => setF({ ...f, qty: v })} /></Field>{can('sell.price') && <Field label={t('price')}><Num value={f.price} onChange={v => setF({ ...f, price: v })} /></Field>}{can('sell.discount') && <Field label={t('line_discount')}><Num value={f.discount} onChange={v => setF({ ...f, discount: v })} /></Field>}</Modal>}
  </li>
}
function Discount({ value, off, onChange }) {
  const { t } = useApp(), [on, setOn] = useState(false), v = value || { type: 'amount', value: '' }
  return <><button type="button" className="rowbtn" onClick={() => setOn(true)}><span>{off ? t('discount') : t('add_discount')}</span>{!!off && <b dir="ltr">−{money(off)}</b>}</button>
    {on && <Modal title={t('discount')} onClose={() => setOn(false)} foot={<><Btn kind="quiet" onClick={() => { onChange(null); setOn(false) }}>{t('remove')}</Btn><Btn onClick={() => setOn(false)}>{t('save')}</Btn></>}>
      <Seg label={t('discount')} value={v.type} onChange={type => onChange({ type, value: '' })} options={[['amount', t('amount')], ['percent', t('percent')]]} /><Field label={t(v.type)}><Num data-first value={v.value} onChange={x => onChange({ ...v, value: v.type === 'percent' ? Math.min(100, x || 0) || '' : x })} /></Field></Modal>}</>
}
export function CustomerPick({ value, onChange }) {
  const { t, catalog, refresh, fail, iqd, can } = useApp(), [adding, setAdding] = useState(false), [f, setF] = useState({ name: '', phone: '' })
  const c = catalog.customers.find(x => x.id === value)
  const save = async () => { try { const r = await post('/customers', f); await refresh(); onChange(r.id); setAdding(false) } catch (e) { fail(e) } }
  return <div className="custpick"><select aria-label={t('customer')} value={value || ''} onChange={e => onChange(Number(e.target.value) || null)}><option value="">{t('no_customer')}</option>{catalog.customers.map(x => <option key={x.id} value={x.id}>{x.name}{x.phone && ` (${x.phone})`}</option>)}</select>
    {can('customers.add') && <IconBtn icon={UserPlus} label={t('new_customer')} onClick={() => setAdding(true)} />}{c?.balance > 0 && <small className="low">{t('owes')} {iqd(c.balance)}</small>}
    {adding && <Modal title={t('new_customer')} onClose={() => setAdding(false)} foot={<Btn onClick={save}>{t('save')}</Btn>}><Field label={t('name')}><Text data-first value={f.name} onChange={v => setF({ ...f, name: v })} /></Field><Field label={t('phone')}><Text dir="ltr" inputMode="tel" value={f.phone} onChange={v => setF({ ...f, phone: v })} /></Field></Modal>}
  </div>
}

function Pay({ cart, sums, setCustomer, onClose, onDone }) {
  const { t, iqd, catalog, sellNow, fail, settings, lang, user, can } = useApp()
  const [how, setHow] = useState('cash'), [got, setGot] = useState(''), [parts, setParts] = useState({ cash: '', card: '' }), [busy, setBusy] = useState(false)
  const [uuid] = useState(() => crypto.randomUUID()) // one per sale, so sending it twice records it once
  const total = sums.total
  const cash = how === 'cash' ? total : how === 'split' ? Math.min(parts.cash || 0, total) : 0
  const card = how === 'card' ? total : how === 'split' ? Math.min(parts.card || 0, total - cash) : 0
  const credit = total - cash - card
  const tendered = how === 'cash' ? (got === '' ? total : got) : cash
  const short = how === 'cash' && tendered < total
  const notes = [...new Set([5000, 10000, 25000, 50000, 100000].map(n => Math.ceil(total / n) * n))].filter(n => n > total).slice(0, 4)
  const go = async () => {
    setBusy(true)
    const sale = { uuid, created_at: new Date().toISOString(), lines: cart.lines, discount: cart.discount?.value ? cart.discount : null, customer_id: cart.customer_id, shift_id: catalog.shift?.id, payments: { cash, card, credit }, tendered }
    try {
      const { id } = await sellNow(sale)
      const doc = { id, uuid: sale.uuid, created_at: sale.created_at, cashier: user.name, customer: catalog.customers.find(c => c.id === cart.customer_id)?.name, subtotal: sums.subtotal, discount: sums.discount, total, cash, card, credit, tendered, items: cart.lines.map(l => ({ ...l, ...pickNames(catalog.byId.get(l.product_id)) })) }
      onDone({ doc, change: changeDue({ cash, tendered }) })
      if (settings.auto_print) printReceipt(doc, settings, lang)
    } catch (e) { fail(e); setBusy(false) }
  }
  return <Modal title={t('pay')} onClose={onClose} foot={<Btn kind="money" busy={busy} disabled={short || (credit > 0 && (!cart.customer_id || !can('sell.debt')))} onClick={go}>{t('complete')}</Btn>}>
    <div className="due"><span>{t('total')}</span><strong>{iqd(total)}</strong></div>
    <Seg label={t('pay')} value={how} onChange={setHow} options={[['cash', t('cash')], ['card', t('card')], ...(can('sell.debt') ? [['credit', t('credit')]] : []), ['split', t('split')]]} />
    {how === 'cash' && <><Field label={t('received')}><Num data-first value={got} placeholder={money(total)} onChange={setGot} onKeyDown={e => e.key === 'Enter' && !short && !busy && go()} /></Field>
      <div className="chips"><button type="button" className="chip" aria-pressed={got === '' || got === total} onClick={() => setGot('')}>{t('exact')}</button>{notes.map(n => <button type="button" className="chip" aria-pressed={got === n} key={n} onClick={() => setGot(n)}>{money(n)}</button>)}</div>
      <div className={`change ${short ? 'bad' : ''}`}><span>{t(short ? 'short' : 'change')}</span><strong dir="ltr">{money(Math.abs(tendered - total))}</strong></div></>}
    {how === 'split' && <><Field label={t('cash')}><Num value={parts.cash} onChange={v => setParts({ ...parts, cash: v })} /></Field><Field label={t('card')}><Num value={parts.card} onChange={v => setParts({ ...parts, card: v })} /></Field>{credit > 0 && <div className={`change ${can('sell.debt') ? '' : 'bad'}`}><span>{t(can('sell.debt') ? 'rest_debt' : 'short')}</span><strong dir="ltr">{money(credit)}</strong></div>}</>}
    {credit > 0 && can('sell.debt') && <><p className="muted">{t('pick_customer')}</p><CustomerPick value={cart.customer_id} onChange={setCustomer} /></>}
  </Modal>
}
const pickNames = p => ({ name_ar: p.name_ar, name_en: p.name_en })

function Sold({ done, onNew }) {
  const { t, settings, lang } = useApp()
  return <div className="soldbox" role="status"><Mark size={120} color="var(--brand)" /><h2>{t('sold')}</h2>
    {done.change > 0 && <div className="change big"><span>{t('change')}</span><strong dir="ltr">{money(done.change)}</strong></div>}
    {!done.doc.id && <p>{t('saved_offline')}</p>}
    <Btn kind="money" onClick={onNew}>{t('new_sale')}</Btn><Btn kind="quiet" icon={Printer} onClick={() => printReceipt(done.doc, settings, lang)}>{t('print_receipt')}</Btn></div>
}
