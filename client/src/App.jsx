import { useState } from 'react'
import { BrowserRouter, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { ShoppingBag, ReceiptText, Package, Boxes, Users, Wallet, Banknote, ChartColumn, Settings as Cog, Menu, Barcode, CircleCheck, CircleAlert, LogOut, Languages, WifiOff } from 'lucide-react'
import { useApp } from './store.jsx'
import { Mark, Btn, Field, Text, Modal } from './ui.jsx'
import { post } from './api.js'
import Sell from './pages/Sell.jsx'
import Sales from './pages/Sales.jsx'
import { Products, Labels } from './pages/Products.jsx'
import Stock from './pages/Stock.jsx'
import { Customers, Expenses, Drawer } from './pages/Money.jsx'
import Reports from './pages/Reports.jsx'
import Settings from './pages/Settings.jsx'

const NAV = [['/', 'sell', ShoppingBag], ['/sales', 'sales', ReceiptText], ['/drawer', 'drawer', Wallet], ['/customers', 'customers', Users], ['/products', 'products', Package, 1], ['/stock', 'stock', Boxes, 1], ['/labels', 'labels', Barcode, 1], ['/expenses', 'expenses', Banknote], ['/reports', 'reports', ChartColumn, 1], ['/settings', 'settings', Cog]]

export default function App() {
  const { phase, toast, t } = useApp()
  return <>
    {phase === 'loading' && <div className="splash"><Mark size={96} color="var(--orange)" /></div>}
    {(phase === 'login' || phase === 'setup') && <Door key={phase} />}
    {phase === 'ready' && <BrowserRouter><Shell /></BrowserRouter>}
    <div className="toasts" role="status" aria-live="polite">{toast && <div key={toast.id} popover="manual" ref={el => el?.showPopover?.()} className={`toast ${toast.bad ? 'bad' : ''}`}>{toast.bad ? <CircleAlert size={20} /> : <CircleCheck size={20} />}<span>{toast.text}</span></div>}</div>
  </>
}

function Shell() {
  const { t, owner, user, nm, settings, online, queue, signOut, lang, setLang } = useApp(), [more, setMore] = useState(false), [wait, setWait] = useState(false), loc = useLocation()
  const nav = NAV.filter(n => owner || !n[3]), stuck = queue.filter(q => q.error).length
  const link = ([to, k, I]) => <NavLink key={to} to={to} end={to === '/'} onClick={() => setMore(false)}><I size={22} aria-hidden="true" /><span>{t(k)}</span></NavLink>
  const tools = <><button type="button" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}><Languages size={22} /><span>{t('language')}</span></button><button type="button" onClick={signOut}><LogOut size={22} /><span>{t('sign_out')}</span></button></>
  return <div className="shell">
    <nav className="rail" aria-label={t('shop')}><div className="brand"><Mark size={46} color="var(--orange)" /><strong>{nm(settings)}</strong></div>{nav.map(link)}<div className="railend"><small>{user.name}</small>{tools}</div></nav>
    <div className="stage">
      {(!online || queue.length > 0) && <button type="button" className={`status ${stuck ? 'stuck' : ''}`} onClick={() => queue.length && setWait(true)}><WifiOff size={18} />{!online && <span>{t('offline')}</span>}{queue.length - stuck > 0 && <span>{t('waiting', { n: queue.length - stuck })}</span>}{stuck > 0 && <span>{t('stuck', { n: stuck })}</span>}</button>}
      <Routes>
        <Route path="/" element={<Sell />} /><Route path="/sales" element={<Sales />} /><Route path="/drawer" element={<Drawer />} /><Route path="/customers" element={<Customers />} /><Route path="/expenses" element={<Expenses />} /><Route path="/settings" element={<Settings />} />
        {owner && <><Route path="/products" element={<Products />} /><Route path="/stock" element={<Stock />} /><Route path="/labels" element={<Labels />} /><Route path="/reports" element={<Reports />} /></>}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
    <nav className="tabs" aria-label={t('more')}>{nav.slice(0, 4).map(link)}<button type="button" aria-pressed={nav.slice(4).some(n => n[0] === loc.pathname)} onClick={() => setMore(true)}><Menu size={22} /><span>{t('more')}</span></button></nav>
    {more && <Modal title={t('more')} onClose={() => setMore(false)}><div className="moregrid">{nav.slice(4).map(link)}{tools}</div></Modal>}
    {wait && <Waiting onClose={() => setWait(false)} />}
  </div>
}

function Waiting({ onClose }) {
  const { t, queue, iqd, when, refresh, dropWaiting } = useApp()
  return <Modal title={t('waiting', { n: queue.length })} onClose={onClose} foot={<Btn onClick={refresh}>{t('send_now')}</Btn>}>
    {queue.some(q => q.error) && <p>{t('stuck_text')}</p>}
    <ul className="plain">{queue.map(({ sale, at, error }) => <li key={sale.uuid}><span>{when(at)}</span><b>{iqd(sale.payments.cash + sale.payments.card + sale.payments.credit)}</b>{error && <Btn kind="quiet danger" onClick={() => confirm(`${t('delete')}?`) && dropWaiting(sale.uuid)}>{t('delete')}</Btn>}</li>)}</ul>
  </Modal>
}

function Door() {
  const { t, phase, status, refresh, fail, lang, setLang } = useApp(), setup = phase === 'setup'
  const [f, setF] = useState({ name: '', username: '', password: '', code: '' }), [busy, setBusy] = useState(false)
  const on = k => v => setF(s => ({ ...s, [k]: v }))
  const go = async e => { e.preventDefault(); setBusy(true); try { await post(setup ? '/setup' : '/login', f); await refresh() } catch (x) { fail(x) } setBusy(false) }
  return <div className="door"><div className="doormark"><Mark size={148} color="var(--orange)" /><div className="word">هدايا هوم</div></div>
    <form onSubmit={go}><h1>{t(setup ? 'setup_title' : 'sign_in')}</h1>{setup && <p className="muted">{t('setup_text')}</p>}
      {setup && status?.needsCode && <Field label={t('setup_code')}><Text value={f.code} onChange={on('code')} required /></Field>}
      {setup && <Field label={t('your_name')}><Text value={f.name} onChange={on('name')} required /></Field>}
      <Field label={t('username')}><Text value={f.username} onChange={on('username')} required dir="ltr" autoComplete="username" autoCapitalize="none" /></Field>
      <Field label={t('password')} hint={setup ? t('password_hint') : null}><Text value={f.password} onChange={on('password')} required type="password" dir="ltr" autoComplete={setup ? 'new-password' : 'current-password'} /></Field>
      <button className="btn money" disabled={busy}>{t(setup ? 'create_account' : 'sign_in')}</button>
      <button type="button" className="btn quiet" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}>{t('language')}</button>
    </form></div>
}
