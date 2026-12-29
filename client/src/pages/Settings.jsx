import { useEffect, useState } from 'react'
import { Printer, Plus, MonitorDown, Languages } from 'lucide-react'
import { useApp, useLoad } from '../store.jsx'
import { Btn, Page, Field, Text, Num, Check, Seg, Modal, Loading } from '../ui.jsx'
import { printReceipt, printLabels, Label } from '../print.jsx'
import { post, put } from '../api.js'

let prompt = null
addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; dispatchEvent(new Event('can-install')) })

export default function Settings() {
  const { t, owner, lang, setLang } = useApp()
  return <Page title={t('settings')} actions={<Btn kind="quiet" icon={Languages} onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}>{t('language')}</Btn>}><div className="settings">{owner && <Shop />}<div className="stack">{owner && <People />}<Install /></div></div></Page>
}
function Shop() {
  const { t, settings, refresh, say, fail, catalog, user, lang } = useApp(), [f, setF] = useState(settings), [busy, setBusy] = useState(false), on = k => v => setF(s => ({ ...s, [k]: v }))
  const save = async () => { setBusy(true); try { await put('/settings', f); await refresh(); say(t('saved')) } catch (e) { fail(e) } setBusy(false) }
  const p = catalog.products[0], ok = f.label_width >= 15 && f.label_height >= 15
  const sample = () => { const items = catalog.products.slice(0, 2).map(x => ({ ...x, qty: 1, discount: 0 })), total = items.reduce((a, i) => a + i.price, 0); return { id: 1, uuid: '', created_at: new Date(), cashier: user.name, subtotal: total, discount: 0, total, cash: total, card: 0, credit: 0, tendered: total, items } }
  const num = k => <Field label={t(k)} key={k}><Num value={f[k]} onChange={on(k)} /></Field>, shift = k => <Field label={t(k)} key={k}><Num signed value={f[k]} onChange={on(k)} /></Field>
  return <section className="card"><h2>{t('shop_info')}</h2><div className="form">{['shop_name_ar', 'shop_name_en', 'phone', 'address'].map(k => <Field key={k} label={t(k)}><Text value={f[k]} onChange={on(k)} /></Field>)}<Field className="full" label={t('receipt_footer')}><Text value={f.receipt_footer} onChange={on('receipt_footer')} /></Field></div>
    <h2>{t('printing')}</h2><div className="field"><span>{t('receipt_width')}</span><Seg label={t('receipt_width')} value={f.receipt_width} onChange={on('receipt_width')} options={[[80, <bdi>80 mm</bdi>], [58, <bdi>58 mm</bdi>]]} /></div><Check label={t('auto_print')} value={f.auto_print} onChange={on('auto_print')} />
    <div className="form">{num('label_width')}{num('label_height')}{shift('label_shift_x')}{shift('label_shift_y')}</div>
    {p && ok && <div className="sticker"><Label p={p} s={{ ...f, label_shift_x: Number(f.label_shift_x) || 0, label_shift_y: Number(f.label_shift_y) || 0 }} /></div>}
    <div className="actions"><Btn kind="quiet" icon={Printer} disabled={!p} onClick={() => printReceipt(sample(), f, lang)}>{t('test_receipt')}</Btn><Btn kind="quiet" icon={Printer} disabled={!p || !ok} onClick={() => printLabels([{ p, n: 1 }], f)}>{t('test_label')}</Btn></div>
    <h2>{t('rules')}</h2><div className="form">{num('cashier_max_discount')}</div><Check label={t('cashier_refund')} value={f.cashier_refund} onChange={on('cashier_refund')} />
    <Btn busy={busy} onClick={save}>{t('save')}</Btn></section>
}
function People() {
  const { t, fail, say } = useApp(), l = useLoad('/users'), [f, setF] = useState(null), on = k => v => setF(s => ({ ...s, [k]: v }))
  const save = async () => { try { await (f.id ? put(`/users/${f.id}`, f) : post('/users', f)); await l.reload(); setF(null); say(t('saved')) } catch (e) { fail(e) } }
  return <section className="card"><h2>{t('users')}</h2>{!l.data ? <Loading of={l} /> : <ul className="rows">{l.data.map(u => <li key={u.id}><button type="button" onClick={() => setF({ ...u, password: '' })}><span className="rmain"><b>{u.name}</b><small><bdi>{u.username}</bdi></small></span><span className="tag">{t(u.role)}</span>{!u.active && <span className="tag warn">{t('inactive')}</span>}</button></li>)}</ul>}<Btn icon={Plus} onClick={() => setF({ name: '', username: '', password: '', role: 'cashier', active: 1 })}>{t('add_user')}</Btn>
    {f && <Modal title={f.id ? f.name : t('add_user')} onClose={() => setF(null)} foot={<Btn onClick={save}>{t('save')}</Btn>}><Field label={t('name')}><Text data-first value={f.name} onChange={on('name')} /></Field><Field label={t('username')}><Text dir="ltr" autoCapitalize="none" value={f.username} onChange={on('username')} /></Field><Field label={t(f.id ? 'new_password' : 'password')} hint={t('password_hint')}><Text type="password" dir="ltr" autoComplete="new-password" value={f.password} onChange={on('password')} /></Field><div className="field"><span>{t('role')}</span><Seg label={t('role')} value={f.role} onChange={on('role')} options={[['cashier', t('cashier')], ['admin', t('admin')]]} /></div>{f.id && <Check label={t('active')} value={f.active} onChange={on('active')} />}</Modal>}</section>
}
function Install() {
  const { t } = useApp(), [can, setCan] = useState(!!prompt), done = matchMedia('(display-mode: standalone)').matches || navigator.standalone
  useEffect(() => { const h = () => setCan(true); addEventListener('can-install', h); return () => removeEventListener('can-install', h) }, [])
  return <section className="card"><h2>{t('install')}</h2>{done ? <p>{t('install_done')}</p> : <>{can && <Btn kind="money" icon={MonitorDown} onClick={async () => { await prompt.prompt(); prompt = null; setCan(false) }}>{t('install_now')}</Btn>}<ul className="tips"><li>{t('install_android')}</li><li>{t('install_ios')}</li><li>{t('install_pc')}</li></ul></>}</section>
}
