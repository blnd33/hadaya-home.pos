import { useState } from 'react'
import { Truck, Contact, Trash2, History, ClipboardCheck } from 'lucide-react'
import { useApp, useLoad, money } from '../store.jsx'
import { Btn, IconBtn, Page, Modal, Field, Text, Num, ProductSearch, Seg, Empty, Loading } from '../ui.jsx'
import { NameList } from './Products.jsx'
import { post } from '../api.js'

export default function Stock() {
  const { t, catalog, nm } = useApp(), [q, setQ] = useState(''), [view, setView] = useState('low'), [one, setOne] = useState(null), [get, setGet] = useState(false), [sup, setSup] = useState(false)
  const rows = view === 'low' ? catalog.products.filter(p => p.stock <= p.low_stock).sort((a, b) => a.stock - b.stock) : []
  return <Page title={t('stock')} actions={<><Btn kind="quiet" icon={Contact} onClick={() => setSup(true)}>{t('suppliers')}</Btn><Btn icon={Truck} onClick={() => setGet(true)}>{t('receive')}</Btn></>}>
    <ProductSearch q={q} setQ={setQ} onPick={p => setOne(p.id)} />
    <Seg label={t('stock')} value={view} onChange={setView} options={[['low', t('low')], ['in', t('purchases')]]} />
    {view === 'in' ? <Deliveries key={String(get)} /> : !rows.length ? <Empty>{t('none_found')}</Empty> : <ul className="rows">{rows.map(p => <li key={p.id}><button type="button" onClick={() => setOne(p.id)}><span className="rmain"><b>{nm(p)}</b><small><bdi>{p.barcode}</bdi></small></span><b className={`amt ${p.stock <= 0 ? 'out' : 'low'}`}>{p.stock <= 0 ? p.stock < 0 ? `${t('out')} (${p.stock})` : t('out') : t('left_n', { n: p.stock })}</b></button></li>)}</ul>}
    {one && <Count p={catalog.byId.get(one)} onClose={() => setOne(null)} />}{get && <Receive onClose={() => setGet(false)} />}
    {sup && <NameList title={t('suppliers')} add={t('add_supplier')} url="/suppliers" rows={catalog.suppliers} fields={[['name', 'name'], ['phone', 'phone']]} onClose={() => setSup(false)} />}
  </Page>
}
function Deliveries() {
  const { t, iqd, when } = useApp(), l = useLoad('/purchases')
  return !l.data ? <Loading of={l} /> : !l.data.length ? <Empty>{t('none_found')}</Empty> : <ul className="rows">{l.data.map(p => <li key={p.id}><div className="row"><span className="rmain"><b>{p.supplier || t('no_supplier')}</b><small>{when(p.created_at)}, {p.pieces} {t('pieces')}{p.note && <>, <bdi>{p.note}</bdi></>}</small></span><b className="amt">{iqd(p.total)}</b></div></li>)}</ul>
}
function Count({ p, onClose }) {
  const { t, nm, when, fail, say, refresh } = useApp(), [n, setN] = useState(''), [note, setNote] = useState(''), moves = useLoad(`/stock/moves?product_id=${p.id}`)
  const save = async () => { try { await post('/stock/adjust', { product_id: p.id, mode: 'set', qty: n, note }); await refresh(); say(t('saved')); onClose() } catch (e) { fail(e) } }
  return <Modal title={nm(p)} onClose={onClose} foot={<Btn icon={ClipboardCheck} disabled={n === ''} onClick={save}>{t('save')}</Btn>}>
    <div className="due"><span>{t('left')}</span><strong>{p.stock}</strong></div><div className="form"><Field label={t('counted_qty')}><Num data-first value={n} onChange={setN} /></Field><Field label={t('reason')}><Text value={note} onChange={setNote} /></Field></div>
    <h3><History size={18} /> {t('history')}</h3>{!moves.data ? <Loading of={moves} /> : <ul className="plain">{moves.data.map(m => <li key={m.id}><span>{t('kind_' + m.kind)}{m.note && <>, <bdi>{m.note}</bdi></>}<small className="muted block">{when(m.created_at)}{m.user && <>, <bdi>{m.user}</bdi></>}</small></span><b dir="ltr" className={m.qty < 0 ? 'low' : 'good'}>{m.qty > 0 ? '+' : '−'}{Math.abs(m.qty)}</b></li>)}</ul>}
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
