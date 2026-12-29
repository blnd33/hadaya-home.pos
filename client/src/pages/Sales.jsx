import { useEffect, useState } from 'react'
import { Printer, ReceiptText, Undo2, TriangleAlert, Search } from 'lucide-react'
import { useApp, useLoad, money } from '../store.jsx'
import { Btn, Page, Range, useRange, Loading, Empty, Modal, Num, Seg, Check, Text, Figures, Table, useAsk } from '../ui.jsx'
import { refundAmount } from '../../../shared/cart.js'
import { printReceipt, printSummary, Summary } from '../print.jsx'
import { post } from '../api.js'
import { PaidTags } from './Dashboard.jsx'

export default function Sales() {
  const { t, iqd, when } = useApp(), [r, setR] = useRange(), [q, setQ] = useState(''), [find, setFind] = useState(''), [id, setId] = useState(null), [how, setHow] = useState(''), [review, setReview] = useState(false), [sheet, setSheet] = useState(false)
  useAsk({ open: v => setId(Number(v)), review: () => setReview(true), from: () => {} })
  useEffect(() => { const h = setTimeout(() => setFind(q), 300); return () => clearTimeout(h) }, [q])
  const first = useLoad('/sales/summary').data?.first ?? null
  const list = useLoad(`/sales?from=${r.from}&to=${r.to}&q=${encodeURIComponent(find)}`), rows = list.data?.filter(s => (!how || s[how] > 0) && (!review || s.flagged)) || [], sum = k => rows.reduce((a, s) => a + Number(s[k]), 0)
  return <Page title={t('sales')} actions={<><Range value={r} onChange={setR} first={first} /><Btn icon={ReceiptText} onClick={() => setSheet(true)}>{t('sales_summary')}</Btn></>}>
    {list.data?.length > 0 && <Figures items={[[t('total'), iqd(sum('total'))], [t('sale_count'), money(rows.length)], [t('average'), money(rows.length ? Math.round(sum('total') / rows.length) : 0)], [t('discounts'), money(sum('discount'))], [t('refunded'), money(sum('refunded'))]]} />}
    {list.data?.length === 1000 && <p className="muted">{t('latest_1000')}</p>}
    <div className="toolbar"><div className="search plainsearch"><Search size={20} aria-hidden="true" /><Text type="search" value={q} onChange={setQ} placeholder={t('sales_search')} aria-label={t('sales_search')} /></div>
      <div className="chips">{[['', 'all_payments'], ['cash', 'cash'], ['card', 'card'], ['credit', 'credit']].map(([k, l]) => <button type="button" key={k} className="chip" aria-pressed={how === k} onClick={() => setHow(k)}>{t(l)}</button>)}<button type="button" className="chip" aria-pressed={review} onClick={() => setReview(v => !v)}><TriangleAlert size={16} aria-hidden="true" />{t('only_review')}</button></div></div>
    {!list.data ? <Loading of={list} /> : !rows.length ? <Empty>{t('none_sales')}</Empty> : <div className="panel flush"><Table rows={rows} onRow={s => setId(s.id)} cols={[
      { k: 'id', label: t('receipt_no'), m: 'main', sort: s => s.id, cell: (s, open) => <span className="who"><span><span>{open(<bdi>#{s.id}</bdi>)} {s.customer && <bdi className="onphone-i">{s.customer}</bdi>}</span><small className="onphone">{when(s.created_at)}{t('sep')}<bdi>{s.cashier}</bdi></small></span></span> },
      { k: 'at', label: t('time'), sort: s => +new Date(s.created_at), cell: s => when(s.created_at) },
      { k: 'who', label: t('cashier'), sort: s => s.cashier, cell: s => <bdi>{s.cashier}</bdi> },
      { k: 'cust', label: t('customer'), sort: s => s.customer || '', cell: s => <bdi>{s.customer}</bdi> },
      { k: 'pcs', label: t('qty'), sort: s => s.pieces, cell: s => s.pieces },
      { k: 'pay', label: t('by_method'), m: 'sub', cell: s => <span className="tags"><PaidTags s={s} />{!!s.flagged && <span className="tag bad"><TriangleAlert size={14} aria-hidden="true" />{t('review')}</span>}{s.refunded > 0 && <span className="tag">{t('refunded')} {money(s.refunded)}</span>}</span> },
      { k: 'sum', label: t('total'), end: true, m: 'side', sort: s => s.total, cell: s => <span className="strong num">{money(s.total)}</span> }]} /></div>}
    {id && <Sale id={id} onClose={() => setId(null)} onChange={list.reload} />}
    {sheet && <SummarySheet start={r} first={first} onClose={() => setSheet(false)} />}
  </Page>
}
function SummarySheet({ start, first, onClose }) {
  const { t, settings: s, lang, user } = useApp(), [r, setR] = useState(start), [at, setAt] = useState(() => new Date()), got = useLoad(`/sales/summary?from=${r.from}&to=${r.to}`)
  useEffect(() => { if (got.data) setAt(new Date()) }, [got.data])
  const paper = { data: got.data, range: r, by: user.name, at, s, lang }
  return <Modal side title={t('sales_summary')} onClose={onClose} foot={<Btn icon={Printer} disabled={!got.data} onClick={() => printSummary(paper)}>{t('print_summary')}</Btn>}>
    <Range value={r} onChange={setR} first={first} />
    {got.data ? <div className="receiptview" role="group" aria-label={t('receipt_preview')}><Summary {...paper} /></div> : <Loading of={got} />}
  </Modal>
}
function Sale({ id, onClose, onChange }) {
  const { t, iqd, when, nm, settings, lang, can: may } = useApp(), sale = useLoad(`/sales/${id}`), [back, setBack] = useState(false), s = sale.data
  const can = s && may('sales.refund') && s.items.some(i => i.refunded < i.qty)
  return <Modal side title={`${t('receipt_no')} \u2066#${id}\u2069`} onClose={onClose} foot={s && <>{can && <Btn kind="quiet" icon={Undo2} onClick={() => setBack(true)}>{t('refund')}</Btn>}<Btn icon={Printer} onClick={() => printReceipt(s, settings, lang)}>{t('print_receipt')}</Btn></>}>
    {!s ? <Loading of={sale} /> : <><p className="muted">{when(s.created_at)}{t('sep')}<bdi>{s.cashier}</bdi>{s.customer && <>{t('sep')}<bdi>{s.customer}</bdi></>}</p>{!!s.flagged && <p className="low"><TriangleAlert size={16} /> {t('review_text')}</p>}
      <ul className="plain">{s.items.map(i => <li key={i.id}><span>{nm(i)}<small className="muted block"><bdi>{i.qty} × {money(i.price)}</bdi>{i.refunded > 0 && `${t('sep')}${t('refunded')} ${i.refunded}`}</small></span><b>{money(i.net)}</b></li>)}</ul>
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
