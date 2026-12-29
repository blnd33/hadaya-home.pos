import { useEffect, useState } from 'react'
import { Printer, Undo2, TriangleAlert } from 'lucide-react'
import { useApp, useLoad, money } from '../store.jsx'
import { Btn, Page, Range, useRange, Loading, Empty, Modal, Num, Seg, Check, Text } from '../ui.jsx'
import { refundAmount } from '../../../shared/cart.js'
import { printReceipt } from '../print.jsx'
import { post } from '../api.js'

export default function Sales() {
  const { t, iqd, when } = useApp(), [r, setR] = useRange(), [q, setQ] = useState(''), [find, setFind] = useState(''), [id, setId] = useState(null)
  useEffect(() => { const h = setTimeout(() => setFind(q), 300); return () => clearTimeout(h) }, [q])
  const list = useLoad(`/sales?from=${r.from}&to=${r.to}&q=${encodeURIComponent(find)}`)
  return <Page title={t('sales')}><Range value={r} onChange={setR} /><div className="search plainsearch"><Text type="search" value={q} onChange={setQ} placeholder={t('sales_search')} aria-label={t('sales_search')} /></div>
    {!list.data ? <Loading of={list} /> : !list.data.length ? <Empty>{t('none_sales')}</Empty> : <ul className="rows">{list.data.map(s => <li key={s.id}><button type="button" onClick={() => setId(s.id)}>
      <span className="rmain"><b><bdi>#{s.id}</bdi>{s.customer && <> <bdi>{s.customer}</bdi></>}</b><small>{when(s.created_at)}, <bdi>{s.cashier}</bdi>, {s.pieces} {t('pieces')}</small></span>
      {!!s.flagged && <span className="tag warn"><TriangleAlert size={14} />{t('review')}</span>}{s.credit > 0 && <span className="tag">{t('credit')}</span>}{s.refunded > 0 && <span className="tag">{t('refunded')} {money(s.refunded)}</span>}<b className="amt">{iqd(s.total)}</b></button></li>)}</ul>}
    {id && <Sale id={id} onClose={() => setId(null)} onChange={list.reload} />}
  </Page>
}
function Sale({ id, onClose, onChange }) {
  const { t, iqd, when, nm, settings, lang, owner } = useApp(), sale = useLoad(`/sales/${id}`), [back, setBack] = useState(false), s = sale.data
  const can = s && (owner || settings.cashier_refund) && s.items.some(i => i.refunded < i.qty)
  return <Modal title={`${t('receipt_no')} #${id}`} onClose={onClose} foot={s && <>{can && <Btn kind="quiet" icon={Undo2} onClick={() => setBack(true)}>{t('refund')}</Btn>}<Btn icon={Printer} onClick={() => printReceipt(s, settings, lang)}>{t('print_receipt')}</Btn></>}>
    {!s ? <Loading of={sale} /> : <><p className="muted">{when(s.created_at)}, <bdi>{s.cashier}</bdi>{s.customer && <>, <bdi>{s.customer}</bdi></>}</p>{!!s.flagged && <p className="low"><TriangleAlert size={16} /> {t('review_text')}</p>}
      <ul className="plain">{s.items.map(i => <li key={i.id}><span>{nm(i)}<small className="muted block"><bdi>{i.qty} × {money(i.price)}</bdi>{i.refunded > 0 && `, ${t('refunded')} ${i.refunded}`}</small></span><b>{money(i.net)}</b></li>)}</ul>
      <dl className="sums">{!!s.discount && <><dt>{t('discount')}</dt><dd dir="ltr">−{money(s.discount)}</dd></>}{['cash', 'card', 'credit'].map(k => !!s[k] && [<dt key={k}>{t(k)}</dt>, <dd key={k + 1}>{money(s[k])}</dd>])}{s.refunds.map(r => [<dt key={r.id}>{t('refunded')} {when(r.created_at)}</dt>, <dd key={r.id + 'x'} dir="ltr">−{money(r.total)}</dd>])}<dt className="strong">{t('total')}</dt><dd className="strong">{iqd(s.total)}</dd></dl></>}
    {back && <Refund s={s} onClose={() => setBack(false)} onDone={() => { setBack(false); sale.reload(); onChange() }} />}
  </Modal>
}
function Refund({ s, onClose, onDone }) {
  const { t, nm, iqd, fail, say, refresh } = useApp()
  const [n, setN] = useState({}), [restock, setRestock] = useState(true), [method, setMethod] = useState(s.credit > 0 ? 'credit' : s.card > s.cash ? 'card' : 'cash'), [busy, setBusy] = useState(false), [uuid] = useState(() => crypto.randomUUID())
  const picked = s.items.filter(i => n[i.id] > 0), total = picked.reduce((a, i) => a + refundAmount(i, n[i.id]), 0)
  const go = async () => { setBusy(true); try { await post(`/sales/${s.id}/refund`, { uuid, method, items: picked.map(i => ({ sale_item_id: i.id, qty: n[i.id], restock })) }); say(`${t('refunded')} ${iqd(total)}`); refresh(); onDone() } catch (e) { fail(e); setBusy(false) } }
  return <Modal title={t('refund_title')} onClose={onClose} foot={<Btn kind="money" busy={busy} disabled={!picked.length} onClick={go}>{t('refund')} {iqd(total)}</Btn>}>
    <ul className="plain">{s.items.filter(i => i.refunded < i.qty).map(i => { const max = i.qty - i.refunded; return <li key={i.id}><span>{nm(i)}<small className="muted block">{t('left_n', { n: max })}</small></span><div className="short"><Num aria-label={t('qty')} value={n[i.id] ?? ''} placeholder="0" onChange={v => setN({ ...n, [i.id]: Math.min(v || 0, max) })} /></div><Btn kind="quiet" onClick={() => setN({ ...n, [i.id]: max })}>{t('all')}</Btn></li> })}</ul>
    <Check label={t('restock')} value={restock} onChange={setRestock} />
    <p>{t('refund_by')}</p><Seg label={t('refund_by')} value={method} onChange={setMethod} options={[['cash', t('cash')], ['card', t('card')], ...(s.customer_id ? [['credit', t('off_debt')]] : [])]} />
  </Modal>
}
