import { useMemo, useRef, useState } from 'react'
import { Plus, Download, Upload, Tags, Trash2, Printer, Pencil } from 'lucide-react'
import { useApp, money } from '../store.jsx'
import { Btn, IconBtn, Page, Modal, Field, Text, Num, ProductSearch, Thumb, Empty, matches } from '../ui.jsx'
import { api, post, put, del } from '../api.js'
import { Label, printLabels } from '../print.jsx'
import { barWidthMm } from '../../../shared/print.js'

const BLANK = { name_ar: '', name_en: '', category_id: '', price: '', cost: '', low_stock: 3, barcode: '', stock: '' }
export function Products() {
  const { t, catalog, nm, iqd, fail, say, refresh } = useApp(), [q, setQ] = useState(''), [cat, setCat] = useState(''), [edit, setEdit] = useState(null), [cats, setCats] = useState(false), [limit, setLimit] = useState(80), file = useRef()
  const list = useMemo(() => catalog.products.filter(p => (!cat || p.category_id === Number(cat)) && (!q.trim() || matches(p, q))), [catalog, q, cat])
  const load = async e => {
    const f = e.target.files[0]; e.target.value = ''
    if (!f || !confirm(t('import_confirm'))) return
    try { const r = await api('POST', '/import/products', f, 'application/octet-stream'); await refresh(); say(t('imported', { a: r.added, b: r.updated })) } catch (x) { fail(x) }
  }
  return <Page title={`${t('products')} (${list.length})`} actions={<><Btn kind="quiet" icon={Tags} onClick={() => setCats(true)}>{t('categories')}</Btn><a className="btn quiet" href="/api/export/products.xlsx" download><Download size={18} /><span>{t('export')}</span></a><Btn kind="quiet" icon={Upload} onClick={() => file.current.click()}>{t('import')}</Btn><input ref={file} type="file" accept=".xlsx" hidden onChange={load} /><Btn icon={Plus} onClick={() => setEdit(BLANK)}>{t('add_product')}</Btn></>}>
    <div className="filters"><ProductSearch q={q} setQ={setQ} results={false} onPick={setEdit} /><select aria-label={t('category')} value={cat} onChange={e => setCat(e.target.value)}><option value="">{t('all')}</option>{catalog.categories.map(c => <option key={c.id} value={c.id}>{nm(c)}</option>)}</select></div>
    {!list.length ? <Empty>{t('none_found')}</Empty> : <ul className="rows">{list.slice(0, limit).map(p => <li key={p.id}><button type="button" onClick={() => setEdit(p)}><Thumb p={p} /><span className="rmain"><b>{nm(p)}</b><small><bdi>{p.barcode}</bdi></small></span><span className={`tag ${p.stock <= p.low_stock ? 'warn' : ''}`}>{t('left_n', { n: p.stock })}</span><b className="amt">{iqd(p.price)}</b></button></li>)}</ul>}
    {list.length > limit && <Btn kind="quiet center" onClick={() => setLimit(l => l + 80)}>{t('more')}</Btn>}
    {edit && <ProductForm start={edit} onClose={() => setEdit(null)} />}
    {cats && <NameList title={t('categories')} add={t('add_category')} url="/categories" rows={catalog.categories} fields={[['name_ar', 'name_ar'], ['name_en', 'name_en']]} onClose={() => setCats(false)} />}
  </Page>
}
async function shrink(file) {
  const img = await createImageBitmap(file), k = Math.min(1, 480 / Math.max(img.width, img.height)), c = document.createElement('canvas')
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height)
  return new Promise(r => c.toBlob(r, 'image/jpeg', 0.82))
}
function ProductForm({ start, onClose }) {
  const { t, catalog, nm, fail, say, refresh } = useApp(), [f, setF] = useState({ ...start, category_id: start.category_id || '' }), [photo, setPhoto] = useState(null), [busy, setBusy] = useState(false), on = k => v => setF(s => ({ ...s, [k]: v }))
  const save = async () => {
    setBusy(true)
    try {
      const body = { ...f, cost: f.cost || 0, low_stock: f.low_stock || 0, stock: f.stock || 0, barcode: String(f.barcode).trim() }
      const r = f.id ? await put(`/products/${f.id}`, body) : await post('/products', body)
      if (!f.id) setF(s => ({ ...s, id: r.id, barcode: r.barcode })) // a failed photo upload must not create it twice
      if (photo) await api('PUT', `/products/${r.id}/image`, photo.blob, 'image/jpeg')
      await refresh(); say(t('saved')); onClose()
    } catch (e) { fail(e); setBusy(false) }
  }
  const remove = async () => { if (!confirm(t('delete_product'))) return; try { await del(`/products/${f.id}`); await refresh(); onClose() } catch (e) { fail(e) } }
  return <Modal title={t(start.id ? 'edit_product' : 'add_product')} onClose={onClose} foot={<>{start.id && <Btn kind="quiet danger" icon={Trash2} onClick={remove}>{t('delete')}</Btn>}<Btn busy={busy} onClick={save}>{t('save')}</Btn></>}>
    <div className="form"><Field className="full" label={t('name_ar')}><Text data-first dir="rtl" value={f.name_ar} onChange={on('name_ar')} /></Field><Field className="full" label={t('name_en')}><Text dir="ltr" value={f.name_en} onChange={on('name_en')} /></Field>
      <Field label={t('price')}><Num value={f.price} onChange={on('price')} /></Field><Field label={t('cost')}><Num value={f.cost} onChange={on('cost')} /></Field>
      <Field label={t('category')}><select value={f.category_id} onChange={e => on('category_id')(e.target.value)}><option value="">{t('no_category')}</option>{catalog.categories.map(c => <option key={c.id} value={c.id}>{nm(c)}</option>)}</select></Field><Field label={t('low_stock')}><Num value={f.low_stock} onChange={on('low_stock')} /></Field>
      <Field label={t('barcode')} hint={start.id ? null : t('barcode_auto')}><Text dir="ltr" value={f.barcode} onChange={on('barcode')} /></Field>{!start.id && <Field label={t('opening_stock')}><Num value={f.stock} onChange={on('stock')} /></Field>}
      <div className="field full"><span>{t('photo')}</span><div className="photo">{photo ? <img className="thumb" src={photo.url} alt="" width="72" height="72" /> : <Thumb p={f} size={72} />}<label className="btn quiet">{t('choose_photo')}<input type="file" accept="image/*" className="sr" onChange={async e => { const x = e.target.files[0]; if (!x) return; try { const blob = await shrink(x); setPhoto({ blob, url: URL.createObjectURL(blob) }) } catch { fail({ code: 'bad_file', status: 1 }) } }} /></label></div></div>
    </div></Modal>
}
export function NameList({ title, add, url, rows, fields, onClose }) {
  const { t, fail, refresh, nm } = useApp(), [f, setF] = useState(null)
  const run = async fn => { try { await fn(); await refresh(); setF(null) } catch (e) { fail(e) } }
  return <Modal title={title} onClose={onClose} foot={<Btn icon={Plus} onClick={() => setF({})}>{add}</Btn>}><ul className="plain">{rows.map(r => <li key={r.id}><span>{r.name || nm(r)}{r.phone && <small className="muted block"><bdi>{r.phone}</bdi></small>}</span><IconBtn icon={Pencil} label={t('edit')} onClick={() => setF(r)} /></li>)}</ul>
    {f && <Modal title={f.id ? t('edit') : add} onClose={() => setF(null)} foot={<>{f.id && <Btn kind="quiet danger" onClick={() => confirm(`${t('delete')}?`) && run(() => del(`${url}/${f.id}`))}>{t('delete')}</Btn>}<Btn onClick={() => run(() => f.id ? put(`${url}/${f.id}`, f) : post(url, f))}>{t('save')}</Btn></>}>{fields.map(([k, l], i) => <Field key={k} label={t(l)}><Text {...(i ? {} : { 'data-first': true })} value={f[k]} onChange={v => setF({ ...f, [k]: v })} /></Field>)}</Modal>}
  </Modal>
}
export function Labels() {
  const { t, catalog, nm, settings } = useApp(), [q, setQ] = useState(''), [items, setItems] = useState([])
  const rows = items.map(i => ({ ...i, p: catalog.byId.get(i.id) })).filter(i => i.p), n = rows.reduce((a, r) => a + (r.n || 0), 0)
  const add = p => setItems(l => l.some(x => x.id === p.id) ? l.map(x => x.id === p.id ? { ...x, n: (x.n || 0) + 1 } : x) : [...l, { id: p.id, n: 1 }])
  const fits = p => !!barWidthMm(p.barcode, settings.label_width)
  return <Page title={t('labels')} actions={<><Btn kind="quiet" disabled={!rows.length} onClick={() => setItems(l => l.map(x => ({ ...x, n: Math.max(0, catalog.byId.get(x.id)?.stock || 0) })))}>{t('label_stock')}</Btn><Btn icon={Printer} disabled={!n || n > 1000} onClick={() => printLabels(rows.filter(r => r.n && fits(r.p)), settings)}>{t('print_n', { n })}</Btn></>}>
    <ProductSearch q={q} setQ={setQ} onPick={add} />
    {!rows.length ? <Empty>{t('labels_empty')}</Empty> : <div className="labelgrid"><ul className="plain card">{rows.map(({ id, n, p }) => <li key={id}><span>{nm(p)}<small className="muted block"><bdi>{p.barcode}</bdi></small>{!fits(p) && <small className="low">{t('label_too_long')}</small>}</span><div className="short"><Num aria-label={t('copies')} value={n} onChange={v => setItems(l => l.map(x => x.id === id ? { ...x, n: Math.min(v, 1000) } : x))} /></div><IconBtn icon={Trash2} label={t('remove')} onClick={() => setItems(l => l.filter(x => x.id !== id))} /></li>)}</ul>
      <div className="labelprev"><p className="muted">{t('preview')} <bdi>{settings.label_width} × {settings.label_height} mm</bdi></p><div className="sticker"><Label p={rows.at(-1).p} s={settings} /></div></div></div>}
  </Page>
}
