import { useEffect, useState } from 'react'
import { Printer, MonitorDown } from 'lucide-react'
import { useApp } from '../store.jsx'
import { Btn, Page, Panel, Field, Text, Num, Check, Seg, Modal, PinInput } from '../ui.jsx'
import { printReceipt, printLabels, Label, Receipt } from '../print.jsx'
import { put } from '../api.js'

let prompt = null
addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; dispatchEvent(new Event('can-install')) })

const SHOP = ['shop_name_ar', 'shop_name_en', 'phone', 'address']
export function Settings() {
  const { t, can, lang, setLang } = useApp(), boss = can('settings.view'), [tab, setTab] = useState(boss ? 'shop' : 'app')
  return <Page title={t('settings')} actions={boss && <Seg label={t('settings')} value={tab} onChange={setTab} options={[['shop', t('shop_tab')], ['print', t('print_tab')], ['app', t('app_tab')]]} />}>
    {boss && tab !== 'app' ? <Shop tab={tab} /> : <div className="settingsgrid"><Install /><Panel title={t('language_title')}><Seg label={t('language_title')} value={lang} onChange={setLang} options={[['ar', 'العربية'], ['en', 'English']]} /></Panel></div>}</Page>
}
/** Both tabs edit one form, so moving between them keeps what was typed. */
function Shop({ tab }) {
  const { t, settings, refresh, say, fail, catalog, user, lang } = useApp(), [f, setF] = useState(settings), [busy, setBusy] = useState(false), on = k => v => setF(s => ({ ...s, [k]: v })), changed = JSON.stringify(f) !== JSON.stringify(settings)
  const save = async () => { setBusy(true); try { await put('/settings', f); const c = await refresh(); if (c) setF(c.settings); say(t('saved')) } catch (e) { fail(e) } setBusy(false) }
  const p = catalog.products[0], ok = f.label_width >= 15 && f.label_height >= 15
  const sample = () => { const items = catalog.products.slice(0, 2).map(x => ({ ...x, qty: 1, discount: 0 })), total = items.reduce((a, i) => a + i.price, 0); return { id: 1, uuid: '', created_at: new Date(), cashier: user.name, subtotal: total, discount: 0, total, cash: total, card: 0, credit: 0, tendered: total, items } }
  const num = k => <Field label={t(k)} key={k}><Num value={f[k]} onChange={on(k)} /></Field>, shift = k => <Field label={t(k)} key={k}><Num signed value={f[k]} onChange={on(k)} /></Field>
  return <><div className="settingsgrid">{tab === 'shop' ? <Panel title={t('shop_info')}><div className="form">{SHOP.map(k => <Field key={k} label={t(k)}><Text value={f[k]} onChange={on(k)} /></Field>)}<Field className="full" label={t('receipt_footer')}><Text value={f.receipt_footer} onChange={on('receipt_footer')} /></Field></div></Panel> : <>
    <Panel title={t('sticker_size')}><div className="form">{num('label_width')}{num('label_height')}{shift('label_shift_x')}{shift('label_shift_y')}</div>
      {p && ok && <div className="sticker"><Label p={p} s={{ ...f, label_shift_x: Number(f.label_shift_x) || 0, label_shift_y: Number(f.label_shift_y) || 0 }} /></div>}<div className="actions"><Btn kind="quiet" icon={Printer} disabled={!p || !ok} onClick={() => printLabels([{ p, n: 1 }], f)}>{t('test_label')}</Btn></div></Panel>
    <Panel title={t('receipt_no_paper')}><div className="field"><span>{t('receipt_width')}</span><Seg label={t('receipt_width')} value={f.receipt_width} onChange={on('receipt_width')} options={[[80, <bdi>80 mm</bdi>], [58, <bdi>58 mm</bdi>]]} /></div><Check label={t('auto_print')} value={f.auto_print} onChange={on('auto_print')} />
      {p && <div className="receiptview" role="group" aria-label={t('receipt_preview')}><Receipt sale={sample()} s={f} lang={lang} /></div>}<div className="actions"><Btn kind="quiet" icon={Printer} disabled={!p} onClick={() => printReceipt(sample(), f, lang)}>{t('test_receipt')}</Btn></div></Panel></>}</div>
    {changed && <div className="savebar"><p>{t('unsaved')}</p><Btn kind="quiet" onClick={() => setF(settings)}>{t('discard')}</Btn><Btn busy={busy} onClick={save}>{t('save')}</Btn></div>}</>
}
export function PasswordForm({ onClose }) {
  const { t, fail, say } = useApp(), [f, setF] = useState({ current: '', password: '' }), [busy, setBusy] = useState(false)
  const save = async () => { setBusy(true); try { await put('/me/password', f); say(t('password_changed')); onClose() } catch (e) { fail(e); setBusy(false) } }
  return <Modal title={t('change_password')} onClose={onClose} foot={<Btn busy={busy} disabled={!f.current || !f.password} onClick={save}>{t('save')}</Btn>}><Field label={t('current_password')}><Text data-first type="password" dir="ltr" autoComplete="current-password" value={f.current} onChange={v => setF({ ...f, current: v })} /></Field><Field label={t('new_pass')} hint={t('password_hint')}><Text type="password" dir="ltr" autoComplete="new-password" value={f.password} onChange={v => setF({ ...f, password: v })} /></Field></Modal>
}
/** Your own PIN: set, change or remove it, and choose whether the drawer asks for it. */
export function PinForm({ onClose }) {
  const { t, fail, say, user, refresh } = useApp(), [f, setF] = useState({ current: '', pin: '', pin_drawer: user.pin_drawer !== false }), [busy, setBusy] = useState(false), on = k => v => setF(s => ({ ...s, [k]: v }))
  const send = async remove => { setBusy(true); try { await put('/me/pin', remove ? { current: f.current, remove } : f); await refresh(); say(t(remove ? 'pin_removed' : 'pin_saved')); onClose() } catch (e) { fail(e); setBusy(false) } }
  const ok = f.current && (f.pin ? f.pin.length >= 4 : user.has_pin)
  return <Modal title={t('pin_own')} onClose={onClose} foot={<>{user.has_pin && <Btn kind="quiet danger" disabled={busy || !f.current} onClick={() => send(true)}>{t('pin_remove')}</Btn>}<Btn busy={busy} disabled={!ok} onClick={() => send()}>{t('save')}</Btn></>}>
    <p>{t('pin_text')}</p>
    <Field label={t('current_password')}><Text data-first type="password" dir="ltr" autoComplete="current-password" value={f.current} onChange={on('current')} /></Field>
    <Field label={t(user.has_pin ? 'pin_new' : 'pin')} hint={t('pin_hint')}><PinInput value={f.pin} onChange={on('pin')} /></Field>
    <Check label={t('pin_drawer')} value={f.pin_drawer} onChange={on('pin_drawer')} /></Modal>
}
function Install() {
  const { t } = useApp(), [can, setCan] = useState(!!prompt), done = matchMedia('(display-mode: standalone)').matches || navigator.standalone
  useEffect(() => { const h = () => setCan(true); addEventListener('can-install', h); return () => removeEventListener('can-install', h) }, [])
  return <Panel title={t('install')}>{done ? <p>{t('install_done')}</p> : <>{can && <Btn kind="money" icon={MonitorDown} onClick={async () => { await prompt.prompt(); prompt = null; setCan(false) }}>{t('install_now')}</Btn>}<ul className="tips"><li>{t('install_android')}</li><li>{t('install_ios')}</li><li>{t('install_pc')}</li></ul></>}</Panel>
}
