import { useMemo, useRef, useState } from 'react'
import { Plus, Download, Upload, Tags, Trash2, Printer, Pencil } from 'lucide-react'
import { useApp, money } from '../store.jsx'
import { Btn, IconBtn, Page, Modal, Field, Text, Num, ProductSearch, Thumb, Empty, matches, Table, Figures, Level, useAsk, MoreActions } from '../ui.jsx'
import { api, post, put, del } from '../api.js'
import { Label, printLabels } from '../print.jsx'
import { barWidthMm } from '../../../shared/print.js'

const BLANK = { name_ar: '', name_en: '', category_id: '', price: '', cost: '', low_stock: 3, barcode: '', stock: '' }
const SHOW = { low: p => p.stock <= p.low_stock && p.stock > 0, out: p => p.stock <= 0, no_cost: p => !p.cost, no_photo: p => !p.image_ver }
export function Products() {
  const { t, catalog, nm, iqd, fail, say, refresh, can } = useApp(), [q, setQ] = useState(''), [cat, setCat] = useState(''), [show, setShow] = useState(''), [edit, setEdit] = useState(null), [cats, setCats] = useState(false), file = useRef(), cost = can('products.cost')
  useAsk({ new: () => can('products.add') && setEdit(BLANK), open: id => setEdit(catalog.byId.get(Number(id)) || null), show: setShow })
  const all = catalog.products, list = useMemo(() => all.filter(p => (!cat || p.category_id === Number(cat)) && (!show || SHOW[show](p)) && (!q.trim() || matches(p, q))), [all, q, cat, show])
  const catName = useMemo(() => new Map(catalog.categories.map(c => [c.id, nm(c)])), [catalog.categories, nm]), n = k => all.filter(SHOW[k]).length
  const load = async e => {
    const f = e.target.files[0]; e.target.value = ''
    if (!f || !confirm(t('import_confirm'))) return
    try { const r = await api('POST', '/import/products', f, 'application/octet-stream'); await refresh(); say(t('imported', { a: r.added, b: r.updated })) } catch (x) { fail(x) }
  }
  return <Page title={t('products')} actions={<><MoreActions items={[{ icon: Tags, label: t('categories'), onClick: () => setCats(true) }, ...(can('products.excel') ? [{ icon: Download, label: t('export'), href: '/api/export/products.xlsx' }, { icon: Upload, label: t('import'), onClick: () => file.current.click() }] : [])]} /><input ref={file} type="file" accept=".xlsx" hidden onChange={load} />{can('products.add') && <Btn icon={Plus} onClick={() => setEdit(BLANK)}>{t('add_product')}</Btn>}</>}>
    <Figures items={[[t('n_products'), money(all.length)], [t('pieces_in_stock'), money(all.reduce((a, p) => a + Math.max(0, p.stock), 0))], [t('stock_value'), iqd(all.reduce((a, p) => a + Math.max(0, p.stock) * p.price, 0))], cost && [t('stock_cost'), iqd(all.reduce((a, p) => a + Math.max(0, p.stock) * p.cost, 0))]]} />
    <div className="toolbar"><ProductSearch q={q} setQ={setQ} results={false} onPick={setEdit} /><select aria-label={t('category')} value={cat} onChange={e => setCat(e.target.value)}><option value="">{t('categories')}: {t('all')}</option>{catalog.categories.map(c => <option key={c.id} value={c.id}>{nm(c)}</option>)}</select>
      <div className="chips">{[['', 'all'], ['low', 'low'], ['out', 'out'], cost && ['no_cost', 'no_cost'], ['no_photo', 'no_photo']].filter(Boolean).map(([k, l]) => <button type="button" key={k} className="chip" aria-pressed={show === k} onClick={() => setShow(k)}>{t(l)} <small className="num">{money(k ? n(k) : all.length)}</small></button>)}</div></div>
    {!list.length ? <Empty>{t('none_found')}</Empty> : <div className="panel flush"><Table rows={list} onRow={setEdit} cols={[
      { k: 'name', label: t('name'), m: 'main', sort: nm, cell: (p, open) => <span className="who"><Thumb p={p} /><span>{open(nm(p))}<small><bdi>{p.barcode}</bdi></small></span></span> },
      { k: 'cat', label: t('category'), sort: p => catName.get(p.category_id) || '', cell: p => catName.get(p.category_id) || <span className="muted">{t('no_category')}</span> },
      { k: 'stock', label: t('stock'), m: 'sub', sort: p => p.stock, cell: p => <Level p={p} /> },
      cost && { k: 'cost', label: t('cost'), end: true, sort: p => p.cost, cell: p => p.cost ? money(p.cost) : <span className="tag">{t('no_cost')}</span> },
      cost && { k: 'margin', label: t('margin'), end: true, sort: p => p.cost ? p.price - p.cost : -Infinity, cell: p => p.cost ? <><bdi dir="ltr">{money(p.price - p.cost)}</bdi>{p.price > 0 && <small className="muted"> {Math.round((p.price - p.cost) / p.price * 100)}%</small>}</> : null },
      { k: 'price', label: t('price'), end: true, m: 'side', sort: p => p.price, cell: p => <span className="strong num">{money(p.price)}</span> }]} /></div>}
    {edit && <ProductForm key={edit.id || 'new'} start={edit} onClose={() => setEdit(null)} />}
    {cats && <NameList page="products" title={t('categories')} add={t('add_category')} url="/categories" rows={catalog.categories} fields={[['name_ar', 'name_ar'], ['name_en', 'name_en']]} onClose={() => setCats(false)} />}
  </Page>
}
async function shrink(file) {
  const img = await createImageBitmap(file), k = Math.min(1, 480 / Math.max(img.width, img.height)), c = document.createElement('canvas')
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height)
  return new Promise(r => c.toBlob(r, 'image/jpeg', 0.82))
}
function ProductForm({ start, onClose }) {
  const { t, catalog, nm, fail, say, refresh, can } = useApp(), may = can(start.id ? 'products.edit' : 'products.add'), [f, setF] = useState({ ...start, category_id: start.category_id || '' }), [photo, setPhoto] = useState(null), [busy, setBusy] = useState(false), on = k => v => setF(s => ({ ...s, [k]: v }))
  const save = async () => {
    setBusy(true)
    try {
      const body = { ...f, cost: f.cost || 0, low_stock: f.low_stock || 0, stock: f.stock || 0, barcode: String(f.barcode).trim() }
      const r = !start.id && f.id && !can('products.edit') ? { id: f.id } : f.id ? await put(`/products/${f.id}`, body) : await post('/products', body)
      if (!f.id) setF(s => ({ ...s, id: r.id, barcode: r.barcode })) // a failed photo upload must not create it twice
      if (photo) await api('PUT', `/products/${r.id}/image`, photo.blob, 'image/jpeg')
      await refresh(); say(t('saved')); onClose()
    } catch (e) { fail(e); setBusy(false) }
  }
  const remove = async () => { if (!confirm(t('delete_product'))) return; try { await del(`/products/${f.id}`); await refresh(); onClose() } catch (e) { fail(e) } }
  return <Modal side title={start.id ? nm(start) : t('add_product')} onClose={onClose} foot={(may || can('products.delete')) && <>{start.id && can('products.delete') && <Btn kind="quiet danger" icon={Trash2} onClick={remove}>{t('delete')}</Btn>}{may && <Btn busy={busy} onClick={save}>{t('save')}</Btn>}</>}>
    <fieldset disabled={!may}><div className="form"><Field className="full" label={t('name_ar')}><Text {...(start.id ? {} : { 'data-first': true })} dir="rtl" value={f.name_ar} onChange={on('name_ar')} /></Field><Field className="full" label={t('name_en')}><Text dir="ltr" value={f.name_en} onChange={on('name_en')} /></Field>
      <Field label={t('price')}><Num value={f.price} onChange={on('price')} /></Field>{can('products.cost') && <Field label={t('cost')} hint={f.cost && f.price ? `${t('margin')}: ${money(f.price - f.cost)}` : null}><Num value={f.cost} onChange={on('cost')} /></Field>}
      <Field label={t('category')}><select value={f.category_id} onChange={e => on('category_id')(e.target.value)}><option value="">{t('no_category')}</option>{catalog.categories.map(c => <option key={c.id} value={c.id}>{nm(c)}</option>)}</select></Field><Field label={t('low_stock')}><Num value={f.low_stock} onChange={on('low_stock')} /></Field>
      <Field label={t('barcode')} hint={start.id ? null : t('barcode_auto')}><Text dir="ltr" value={f.barcode} onChange={on('barcode')} /></Field>{!start.id && <Field label={t('opening_stock')}><Num value={f.stock} onChange={on('stock')} /></Field>}
      <div className="field full"><span>{t('photo')}</span><div className="photo">{photo ? <img className="thumb" src={photo.url} alt="" width="72" height="72" /> : <Thumb p={f} size={72} />}{may && <label className="btn quiet">{t('choose_photo')}<input type="file" accept="image/*" className="sr" onChange={async e => { const x = e.target.files[0]; if (!x) return; try { const blob = await shrink(x); setPhoto({ blob, url: URL.createObjectURL(blob) }) } catch { fail({ code: 'bad_file', status: 1 }) } }} /></label>}</div></div>
    </div></fieldset></Modal>
}
/** Names a person can add to and edit, as far as their permissions on `page` go. */
export function NameList({ page, title, add, url, rows, fields, onClose }) {
  const { t, fail, refresh, nm, can } = useApp(), [f, setF] = useState(null)
  const run = async fn => { try { await fn(); await refresh(); setF(null) } catch (e) { fail(e) } }
  return <Modal title={title} onClose={onClose} side foot={can(`${page}.add`) && <Btn icon={Plus} onClick={() => setF({})}>{add}</Btn>}><ul className="plain">{rows.map(r => <li key={r.id}><span>{nm(r)}</span>{can(`${page}.edit`) && <IconBtn icon={Pencil} label={`${t('edit')} ${nm(r)}`} onClick={() => setF(r)} />}</li>)}</ul>
    {f && <Modal title={f.id ? t('edit') : add} onClose={() => setF(null)} foot={<>{f.id && can(`${page}.delete`) && <Btn kind="quiet danger" onClick={() => confirm(t('delete_ask')) && run(() => del(`${url}/${f.id}`))}>{t('delete')}</Btn>}<Btn onClick={() => run(() => f.id ? put(`${url}/${f.id}`, f) : post(url, f))}>{t('save')}</Btn></>}>{fields.map(([k, l], i) => <Field key={k} label={t(l)}><Text {...(i ? {} : { 'data-first': true })} value={f[k]} onChange={v => setF({ ...f, [k]: v })} /></Field>)}</Modal>}
  </Modal>
}
/** Every product, to pick the ones that need stickers. A scan adds the product and shows what was picked. */
export function Labels() {
  const { t, catalog, nm, settings } = useApp(), [q, setQ] = useState(''), [items, setItems] = useState([]), [only, setOnly] = useState(false), [limit, setLimit] = useState(60)
  const rows = items.map(i => ({ ...i, p: catalog.byId.get(i.id) })).filter(i => i.p), n = rows.reduce((a, r) => a + (r.n || 0), 0), count = new Map(rows.map(r => [r.id, r.n])), mine = only && rows.length > 0
  const add = p => setItems(l => l.some(x => x.id === p.id) ? l.map(x => x.id === p.id ? { ...x, n: (x.n || 0) + 1 } : x) : [...l, { id: p.id, n: 1 }])
  const scanned = p => { add(p); setOnly(true) }
  useAsk({ add: id => { const p = catalog.byId.get(Number(id)); if (p) scanned(p) } })
  const list = useMemo(() => (mine ? items.map(i => catalog.byId.get(i.id)).filter(Boolean) : catalog.products).filter(p => !q.trim() || matches(p, q)), [catalog, items, mine, q])
  const fits = p => !!barWidthMm(p.barcode, settings.label_width), sample = rows.at(-1)?.p || list[0]
  const show = v => { setOnly(v); setLimit(60) }
  return <Page title={t('labels')}>
    <div className="toolbar"><ProductSearch q={q} setQ={v => { setQ(v); setLimit(60) }} onPick={scanned} results={false} />
      <div className="chips"><button type="button" className="chip" aria-pressed={!mine} onClick={() => show(false)}>{t('all')} <small className="num">{money(catalog.products.length)}</small></button><button type="button" className="chip" aria-pressed={mine} disabled={!rows.length} onClick={() => show(true)}>{t('labels_picked')} <small className="num">{money(rows.length)}</small></button></div></div>
    <p className="muted">{t('labels_help')}</p>
    {!list.length ? <Empty>{t('none_found')}</Empty> : <div className={`labelgrid ${mine ? '' : 'all'}`}><div><ul className="plain panel picklist">{list.slice(0, limit).map(p => <li key={p.id}>
      <button type="button" className="lines-link asbtn" onClick={() => add(p)}><Thumb p={p} /><span><b>{nm(p)}</b><small><bdi>{p.barcode}</bdi></small>{!fits(p) && <small className="low">{t('label_too_long')}</small>}</span>{!count.has(p.id) && <Plus size={22} aria-hidden="true" />}</button>
      {count.has(p.id) && <><div className="short"><Num aria-label={t('copies')} value={count.get(p.id)} onChange={v => setItems(l => l.map(x => x.id === p.id ? { ...x, n: Math.min(v, 1000) } : x))} /></div><IconBtn icon={Trash2} label={t('remove')} onClick={() => setItems(l => l.filter(x => x.id !== p.id))} /></>}</li>)}</ul>
      {list.length > limit && <Btn kind="quiet center" onClick={() => setLimit(l => l + 60)}>{t('show_more', { n: money(list.length - limit) })}</Btn>}</div>
      {sample && <div className="panel labelprev"><h2>{t('preview')}</h2><p className="muted"><bdi>{settings.label_width} × {settings.label_height} mm</bdi></p><div className="sticker"><Label p={sample} s={settings} /></div></div>}</div>}
    {rows.length > 0 && <div className="savebar printbar"><Btn kind="quiet" onClick={() => setItems(l => l.map(x => ({ ...x, n: Math.max(0, catalog.byId.get(x.id)?.stock || 0) })))}>{t('label_stock')}</Btn><Btn icon={Printer} disabled={!n || n > 1000} onClick={() => printLabels(rows.filter(r => r.n && fits(r.p)), settings)}>{t('print_n', { n })}</Btn></div>}
  </Page>
}
