import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import JsBarcode from 'jsbarcode'
import { barWidthMm, receiptPaper } from '../../shared/print.js'
import { translator } from './i18n.js'
import { Mark } from './ui.jsx'
import { money } from './store.jsx'

const root = createRoot(document.getElementById('print'))
const pageStyle = document.head.appendChild(document.createElement('style'))
const PX = 96 / 25.4

/** Prints one element. Height null means "as long as the content", for receipt rolls. */
async function printNode(node, width, height) {
  flushSync(() => root.render(node))
  await document.fonts.ready
  const el = document.getElementById('print')
  const h = height ?? Math.ceil(el.firstElementChild.getBoundingClientRect().height / PX) + 4
  pageStyle.textContent = `@media print { @page { size: ${width}mm ${h}mm; margin: 0 } }`
  await new Promise(r => setTimeout(r, 60))
  window.print()
}

export function Bars({ code, width, height }) {
  const unit = barWidthMm(code, width)
  if (!unit) return null
  const out = {}; JsBarcode(out, code, { format: 'CODE128' })
  const bits = out.encodings.map(e => e.data).join('')
  const bars = [...bits.matchAll(/1+/g)].map(m => <rect key={m.index} x={m.index} y="0" width={m[0].length} height="10" />)
  const w = bits.length * unit
  // Start on a whole printer dot so every bar stays sharp.
  const start = Math.round((width - w) / 2 / 0.125) * 0.125
  return <svg className="bars" viewBox={`0 0 ${bits.length} 10`} preserveAspectRatio="none" shapeRendering="crispEdges" style={{ width: `${w}mm`, height: `${height}mm`, marginLeft: `${start}mm` }}>{bars}</svg>
}
export function Label({ p, s }) {
  const W = s.label_width, H = s.label_height, k = Math.min(H / 25, W / 40)
  return <div className="label" dir="rtl" style={{ width: `${W}mm`, height: `${H}mm`, fontSize: `${2.5 * k}mm` }}>
    <div className="labelin" style={{ transform: `translate(${s.label_shift_x}mm, ${s.label_shift_y}mm)` }}>
      <div className="lname">{p.name_ar}</div>
      <div className="lprice">{money(p.price)} <small>د.ع</small></div>
      <div className="lbars" dir="ltr"><Bars code={p.barcode} width={W} height={7.5 * k} /></div>
      <div className="lcode" dir="ltr">{p.barcode}</div>
    </div></div>
}
export const printLabels = (items, s) => printNode(<div>{items.flatMap(({ p, n }) => Array.from({ length: n }, (_, i) => <Label key={`${p.id}-${i}`} p={p} s={s} />))}</div>, s.label_width, s.label_height)

export function Receipt({ sale, s, lang }) {
  const t = translator(lang), { paper, printable } = receiptPaper(s.receipt_width)
  const row = (k, v, cls = '') => <div className={`rrow ${cls}`}><span>{k}</span><span dir="ltr">{v}</span></div>
  const at = new Date(sale.created_at).toLocaleString('en-GB', { timeZone: 'Asia/Baghdad', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })
  const change = Math.max(0, sale.tendered - sale.cash)
  return <div className={`receipt w${paper}`} dir={lang === 'ar' ? 'rtl' : 'ltr'} style={{ width: `${paper}mm` }}><div style={{ width: `${printable}mm`, margin: '0 auto' }}>
    <div className="rtop"><Mark size={paper === 80 ? 64 : 48} color="#000" /><strong>{lang === 'ar' ? s.shop_name_ar : s.shop_name_en}</strong>{s.address && <div>{s.address}</div>}{s.phone && <div dir="ltr">{s.phone}</div>}</div>
    {row(t('receipt_no'), sale.id || sale.uuid.slice(0, 8).toUpperCase())}{row(t('date'), at)}{row(t('cashier'), sale.cashier)}{sale.customer && row(t('customer'), sale.customer)}
    <div className="ritems">{sale.items.map((i, n) => <div key={n} className="ritem"><div>{(lang === 'en' && i.name_en) || i.name_ar}</div><div className="rrow"><span dir="ltr">{i.qty} × {money(i.price)}{i.discount ? ` − ${money(i.discount)}` : ''}</span><b dir="ltr">{money(i.qty * i.price - i.discount)}</b></div></div>)}</div>
    {!!sale.discount && <>{row(t('subtotal'), money(sale.subtotal))}{row(t('discount'), `−${money(sale.discount)}`)}</>}
    {row(t('total'), `${money(sale.total)} IQD`, 'rtotal')}
    {!!sale.cash && row(t('cash'), money(sale.tendered > sale.cash ? sale.tendered : sale.cash))}{!!change && row(t('change'), money(change))}{!!sale.card && row(t('card'), money(sale.card))}{!!sale.credit && row(t('credit'), money(sale.credit))}
    {sale.refunds?.length > 0 && row(t('refunded'), `−${money(sale.refunds.reduce((a, r) => a + r.total, 0))}`)}
    <div className="rfoot">{s.receipt_footer}</div>
    <div className="rmaker" dir="ltr">Developed by Coda Agency<br />+964 750 730 8005</div>
  </div></div>
}
export const printReceipt = (sale, s, lang) => printNode(<Receipt sale={sale} s={s} lang={lang} />, receiptPaper(s.receipt_width).paper, null)
