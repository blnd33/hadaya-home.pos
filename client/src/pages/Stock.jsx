import { useState } from 'react'
import { Truck, Trash2, History, ClipboardCheck, Plus, Phone } from 'lucide-react'
import { useApp, useLoad, money } from '../store.jsx'
import { Btn, IconBtn, Page, Modal, Field, Text, Num, ProductSearch, Seg, Empty, Loading, Table, Figures, Level, Thumb, matches, useAsk } from '../ui.jsx'
import { post, put, del } from '../api.js'

const STATE = { all: () => true, low: p => p.stock <= p.low_stock && p.stock > 0, out: p => p.stock <= 0 }
export function Stock() {
  const { t, catalog, nm, can, iqd } = useApp(), all = catalog.products, [q, setQ] = useState(''), [view, setView] = useState('low'), [one, setOne] = useState(null), [get, setGet] = useState(false), [done, setDone] = useState(0)
  useAsk({ show: v => setView(STATE[v] ? v : 'low'), open: id => setOne(Number(id)), receive: () => can('stock.receive') && setGet(true) })
  const n = k => all.filter(STATE[k]).length, rows = view === 'in' ? [] : all.filter(p => q.trim() ? matches(p, q) : STATE[view](p)).sort((a, b) => view === 'all' ? 0 : a.stock - b.stock)
  return <Page title={t('stock')} actions={can('stock.receive') && <Btn icon={Truck} onClick={() => setGet(true)}>{t('receive')}</Btn>}>
    <Figures items={[[t('pieces_in_stock'), money(all.reduce((a, p) => a + Math.max(0, p.stock), 0))], [t('low'), <span className={n('low') ? 'low' : ''}>{money(n('low'))}</span>], [t('out'), <span className={n('out') ? 'out' : ''}>{money(n('out'))}</span>], can('products.cost') && [t('stock_cost'), iqd(all.reduce((a, p) => a + Math.max(0, p.stock) * p.cost, 0))]]} />
    <div className="toolbar"><ProductSearch q={q} setQ={v => { setQ(v); if (v && view === 'in') setView('all') }} results={false} onPick={p => setOne(p.id)} />
      <Seg label={t('stock_state')} value={view} onChange={v => { setView(v); setQ('') }} options={[['low', t('low')], ['out', t('out')], ['all', t('all')], ...(can('stock.receive') ? [['in', t('purchases')]] : [])]} /></div>
    {view === 'in' ? <Deliveries key={done} /> : !rows.length ? <Empty>{t(q ? 'none_found' : view === 'out' ? 'nothing_out' : 'nothing_low')}</Empty> : <div className="panel flush"><Table key={view} rows={rows} onRow={p => setOne(p.id)} cols={[
      { k: 'name', label: t('name'), m: 'main', sort: nm, cell: (p, open) => <span className="who"><Thumb p={p} /><span>{open(nm(p))}<small><bdi>{p.barcode}</bdi></small></span></span> },
      { k: 'left', label: t('left'), m: 'side', sort: p => p.stock, cell: p => <Level p={p} /> },
      { k: 'warn', label: t('warn_at'), sort: p => p.low_stock, cell: p => p.low_stock },
      can('products.cost') && { k: 'cost', label: t('cost'), end: true, sort: p => p.cost, cell: p => p.cost ? money(p.cost) : <span className="tag">{t('no_cost')}</span> },
      { k: 'price', label: t('price'), end: true, sort: p => p.price, cell: p => <span className="num strong">{money(p.price)}</span> }]} /></div>}
    {one && catalog.byId.get(one) && <Count p={catalog.byId.get(one)} onClose={() => setOne(null)} />}{get && <Receive onClose={() => { setGet(false); setDone(d => d + 1) }} />}
  </Page>
}
function Deliveries() {
  const { t, when, can } = useApp(), l = useLoad('/purchases')
  return !l.data ? <Loading of={l} /> : !l.data.length ? <Empty>{t('none_deliveries')}</Empty> : <div className="panel flush"><Table rows={l.data} cols={[
    { k: 'who', label: t('supplier'), m: 'main', sort: p => p.supplier || '', cell: p => <span className="who"><span><b>{p.supplier || t('no_supplier')}</b><small className="onphone">{when(p.created_at)}</small></span></span> },
    { k: 'at', label: t('date'), sort: p => +new Date(p.created_at), cell: p => when(p.created_at) },
    { k: 'pcs', label: t('qty'), m: 'sub', sort: p => p.pieces, cell: p => t('n_pieces', { n: money(p.pieces) }) },
    { k: 'note', label: t('note'), cell: p => <bdi>{p.note}</bdi> },
    can('products.cost') && { k: 'sum', label: t('total'), end: true, m: 'side', sort: p => p.total, cell: p => <span className="strong num">{money(p.total)}</span> }]} /></div>
}
export function Suppliers() {
  const { t, can, when, fail, refresh, say, iqd } = useApp(), l = useLoad('/suppliers', { keep: true }), [f, setF] = useState(null), cost = can('products.cost'), sum = l.data?.reduce((a, s) => a + Number(s.total || 0), 0)
  const run = async fn => { try { await fn(); await Promise.all([l.reload(), refresh()]); setF(null); say(t('saved')) } catch (e) { fail(e) } }, on = k => v => setF({ ...f, [k]: v }), may = f && can(f.id ? 'suppliers.edit' : 'suppliers.add')
  return <Page title={t('suppliers')} actions={can('suppliers.add') && <Btn icon={Plus} onClick={() => setF({ name: '', phone: '' })}>{t('add_supplier')}</Btn>}>
    {!l.data ? <Loading of={l} /> : !l.data.length ? <Empty>{t('none_suppliers')}</Empty> : <><Figures items={[[t('suppliers'), money(l.data.length)], [t('deliveries_n'), money(l.data.reduce((a, s) => a + s.deliveries, 0))], cost && [t('bought_total'), iqd(sum)]]} />
      <div className="panel flush"><Table rows={l.data} onRow={setF} cols={[
        { k: 'name', label: t('name'), m: 'main', sort: s => s.name, cell: (s, open) => <span className="who"><span>{open(<bdi>{s.name}</bdi>)}<small className="onphone"><bdi>{s.phone}</bdi></small></span></span> },
        { k: 'phone', label: t('phone'), cell: s => <bdi>{s.phone}</bdi> },
        { k: 'n', label: t('deliveries_n'), m: 'sub', sort: s => s.deliveries, cell: s => money(s.deliveries) },
        { k: 'last', label: t('last_delivery'), sort: s => s.last ? +new Date(s.last) : 0, cell: s => s.last ? when(s.last, false) : <span className="muted">{t('never_yet')}</span> },
        cost && { k: 'sum', label: t('bought_total'), end: true, m: 'side', sort: s => Number(s.total), cell: s => <span className="strong num">{money(s.total)}</span> }]} /></div></>}
    {f && <Modal title={f.id ? f.name : t('add_supplier')} onClose={() => setF(null)} foot={(may || f.id) && <>{f.id && can('suppliers.delete') && <Btn kind="quiet danger" icon={Trash2} onClick={() => confirm(t('delete_ask')) && run(() => del(`/suppliers/${f.id}`))}>{t('delete')}</Btn>}{f.id && f.phone && <a className="btn quiet" href={`tel:${f.phone}`}><Phone size={18} aria-hidden="true" /><span>{t('call')}</span></a>}{may && <Btn onClick={() => run(() => f.id ? put(`/suppliers/${f.id}`, f) : post('/suppliers', f))}>{t('save')}</Btn>}</>}>
      <fieldset disabled={!may}><Field label={t('name')}><Text data-first value={f.name} onChange={on('name')} /></Field><Field label={t('phone')}><Text dir="ltr" inputMode="tel" value={f.phone} onChange={on('phone')} /></Field></fieldset></Modal>}
  </Page>
}
function Count({ p, onClose }) {
  const { t, nm, when, fail, say, refresh, can } = useApp(), [n, setN] = useState(''), [note, setNote] = useState(''), moves = useLoad(`/stock/moves?product_id=${p.id}`)
  const save = async () => { try { await post('/stock/adjust', { product_id: p.id, mode: 'set', qty: n, note }); await refresh(); say(t('saved')); onClose() } catch (e) { fail(e) } }
  return <Modal side title={nm(p)} onClose={onClose} foot={can('stock.count') && <Btn icon={ClipboardCheck} disabled={n === ''} onClick={save}>{t('save')}</Btn>}>
    <div className="formhero"><Thumb p={p} size={72} /><div className="grow"><p className="muted"><bdi>{p.barcode}</bdi></p><Level p={p} /></div></div>{can('stock.count') && <div className="form"><Field label={t('counted_qty')}><Num data-first value={n} onChange={setN} /></Field><Field label={t('reason')}><Text value={note} onChange={setNote} /></Field></div>}
    <h3><History size={18} /> {t('history')}</h3>{!moves.data ? <Loading of={moves} /> : <ul className="plain">{moves.data.map(m => <li key={m.id}><span>{t('kind_' + m.kind)}{m.note && <>{t('sep')}<bdi>{m.note}</bdi></>}<small className="muted block">{when(m.created_at)}{m.user && <>{t('sep')}<bdi>{m.user}</bdi></>}</small></span><b dir="ltr" className={m.qty < 0 ? 'low' : 'good'}>{m.qty > 0 ? '+' : '−'}{Math.abs(m.qty)}</b></li>)}</ul>}
  </Modal>
}
function Receive({ onClose }) {
  const { t, catalog, nm, iqd, fail, say, refresh } = useApp(), [q, setQ] = useState(''), [items, setItems] = useState([]), [supplier_id, setSup] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  const add = p => setItems(l => l.some(x => x.product_id === p.id) ? l.map(x => x.product_id === p.id ? { ...x, qty: (x.qty || 0) + 1 } : x) : [...l, { product_id: p.id, qty: 1, cost: p.cost || '' }])
  const edit = (id, k) => v => setItems(l => l.map(x => x.product_id === id ? { ...x, [k]: v } : x))
  const save = async () => { setBusy(true); try { await post('/purchases', { supplier_id, note, items: items.map(i => ({ ...i, cost: i.cost || 0 })) }); await refresh(); say(t('saved')); onClose() } catch (e) { fail(e); setBusy(false) } }
  return <Modal wide title={t('receive')} onClose={onClose} foot={<><b className="amt">{iqd(items.reduce((a, i) => a + (i.qty || 0) * (i.cost || 0), 0))}</b><Btn busy={busy} disabled={!items.length} onClick={save}>{t('receive_save')}</Btn></>}>
    <ProductSearch q={q} setQ={setQ} onPick={add} />
    {!items.length ? <p className="muted">{t('receive_empty')}</p> : <ul className="plain">{items.map(i => <li key={i.product_id} className="recv"><span>{nm(catalog.byId.get(i.product_id))}</span><Field label={t('qty')}><Num value={i.qty} onChange={edit(i.product_id, 'qty')} /></Field><Field label={t('unit_cost')}><Num value={i.cost} onChange={edit(i.product_id, 'cost')} /></Field><IconBtn icon={Trash2} label={t('remove')} onClick={() => setItems(l => l.filter(x => x !== i))} /></li>)}</ul>}
    <div className="form"><Field label={t('supplier')}><select value={supplier_id} onChange={e => setSup(e.target.value)}><option value="">{t('no_supplier')}</option>{catalog.suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field><Field label={t('note')}><Text value={note} onChange={setNote} /></Field></div>
  </Modal>
}
