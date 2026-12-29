import { useEffect, useState } from 'react'
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { LayoutDashboard, ShoppingBag, ReceiptText, Package, Boxes, Users, Wallet, Banknote, ChartColumn, Settings as Cog, Menu, Barcode, CircleCheck, CircleAlert, LogOut, Languages, WifiOff, Truck, ShieldCheck, Search, PanelLeft, KeyRound, ChevronDown, Lock, Hash } from 'lucide-react'
import { useApp } from './store.jsx'
import { Mark, Btn, Field, Text, Modal, Avatar, Thumb, matches, useMenu, PinPad } from './ui.jsx'
import { get, post } from './api.js'
import Dashboard from './pages/Dashboard.jsx'
import Sell from './pages/Sell.jsx'
import Sales from './pages/Sales.jsx'
import { Products, Labels } from './pages/Products.jsx'
import { Stock, Suppliers } from './pages/Stock.jsx'
import { Customers, Expenses, Drawer } from './pages/Money.jsx'
import Reports from './pages/Reports.jsx'
import People from './pages/People.jsx'
import { Settings, PasswordForm, PinForm } from './pages/Settings.jsx'

// [address, name, picture, permission, page]
const NAV = [
  ['daily', [['/dashboard', 'dashboard', LayoutDashboard, 'dashboard.view', Dashboard], ['/sell', 'sell', ShoppingBag, 'sell.view', Sell], ['/sales', 'sales', ReceiptText, 'sales.view', Sales], ['/drawer', 'drawer', Wallet, 'drawer.view', Drawer], ['/customers', 'customers', Users, 'customers.view', Customers]]],
  ['goods', [['/products', 'products', Package, 'products.view', Products], ['/stock', 'stock', Boxes, 'stock.view', Stock], ['/labels', 'labels', Barcode, 'products.labels', Labels], ['/suppliers', 'suppliers', Truck, 'suppliers.view', Suppliers]]],
  ['money', [['/expenses', 'expenses', Banknote, 'expenses.view', Expenses], ['/reports', 'reports', ChartColumn, 'reports.view', Reports]]],
  ['system', [['/users', 'users', ShieldCheck, 'users.view', People], ['/settings', 'settings', Cog, null, Settings]]]
]

export default function App() {
  const { phase, toast } = useApp()
  return <>
    {phase === 'loading' && <div className="splash"><Mark size={96} color="var(--brand)" /></div>}
    {(phase === 'login' || phase === 'setup') && <Door key={phase} />}
    {phase === 'ready' && <BrowserRouter><Shell /></BrowserRouter>}
    <div className="toasts" role="status" aria-live="polite">{toast && <div key={toast.id} popover="manual" ref={el => el?.showPopover?.()} className={`toast ${toast.bad ? 'bad' : ''}`}>{toast.bad ? <CircleAlert size={20} /> : <CircleCheck size={20} />}<span>{toast.text}</span></div>}</div>
  </>
}

function Shell() {
  const { t, can, user, nm, settings, online, queue, catalog } = useApp()
  const [more, setMore] = useState(false), [wait, setWait] = useState(false), [jump, setJump] = useState(false), [slim, setSlim] = useState(() => localStorage.slim === '1'), loc = useLocation()
  const groups = NAV.map(([g, items]) => [g, items.filter(n => !n[3] || can(n[3]))]).filter(g => g[1].length), nav = groups.flatMap(g => g[1])
  const home = nav[0][0], stuck = queue.filter(q => q.error).length, low = catalog.products.filter(p => p.stock <= p.low_stock).length
  useEffect(() => { localStorage.slim = slim ? '1' : '' }, [slim])
  useEffect(() => { const h = e => { if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') { e.preventDefault(); if (!document.querySelector('dialog[open]')) setJump(true) } }; addEventListener('keydown', h); return () => removeEventListener('keydown', h) }, [])
  const link = ([to, k, I]) => <NavLink key={to} to={to} onClick={() => setMore(false)} title={slim ? t(k) : undefined}><I size={20} aria-hidden="true" /><span>{t(k)}</span>{k === 'stock' && low > 0 && <small className="count">{low}</small>}</NavLink>
  return <div className={`shell ${slim ? 'slim' : ''}`}>
    <nav className="side" aria-label={t('shop')}>
      <Link to={home} className="brand"><Mark size={44} color="var(--brand)" /><strong>{nm(settings)}</strong></Link>
      <div className="sidelinks">{groups.map(([g, items]) => <div key={g} role="group" aria-label={t('g_' + g)}><p>{t('g_' + g)}</p>{items.map(link)}</div>)}</div>
      <button type="button" className="slimbtn" onClick={() => setSlim(s => !s)} aria-label={t(slim ? 'expand' : 'collapse')}><PanelLeft size={20} aria-hidden="true" /><span>{t('collapse')}</span></button>
    </nav>
    <div className="stage">
      <header className="topbar">
        <Link to={home} className="topmark" aria-label={nm(settings)}><Mark size={34} color="var(--brand)" /></Link>
        <button type="button" className={`jump ${loc.pathname === '/sell' ? 'tiny' : ''}`} aria-label={t('jump')} onClick={() => setJump(true)}><Search size={18} aria-hidden="true" /><span>{t('jump')}</span><kbd>Ctrl K</kbd></button>
        <Clock />
        {can('drawer.view') && <Link to="/drawer" className={`drawerchip ${catalog.shift ? 'open' : ''}`} aria-label={t(catalog.shift ? 'drawer_open' : 'drawer_shut')} title={t(catalog.shift ? 'drawer_open' : 'drawer_shut')}>{catalog.shift ? <Wallet size={18} aria-hidden="true" /> : <Lock size={18} aria-hidden="true" />}<span>{t(catalog.shift ? 'drawer_open' : 'drawer_shut')}</span></Link>}
        <UserMenu />
      </header>
      {(!online || queue.length > 0) && <button type="button" className={`status ${stuck ? 'stuck' : ''}`} onClick={() => queue.length && setWait(true)}><WifiOff size={18} />{!online && <span>{t('offline')}</span>}{queue.length - stuck > 0 && <span>{t('waiting', { n: queue.length - stuck })}</span>}{stuck > 0 && <span>{t('stuck', { n: stuck })}</span>}</button>}
      <div className="content" key={loc.pathname}>
        {nav.length === 1 && <p className="notice noaccess">{t('no_access')}</p>}
        <Routes>{nav.map(([to, k, , , Screen]) => <Route key={to} path={to} element={<Screen />} />)}<Route path="*" element={<Navigate to={home} replace />} /></Routes>
      </div>
    </div>
    <nav className="tabs" aria-label={t('more')}>{nav.slice(0, 4).map(link)}<button type="button" aria-pressed={nav.slice(4).some(n => n[0] === loc.pathname)} onClick={() => setMore(true)}><Menu size={20} aria-hidden="true" /><span>{t('more')}</span></button></nav>
    {more && <Modal title={t('more')} onClose={() => setMore(false)}>{groups.map(([g, items]) => { const rest = items.filter(n => !nav.slice(0, 4).includes(n)); return !!rest.length && <div key={g} className="moregroup"><h3>{t('g_' + g)}</h3><div className="moregrid">{rest.map(link)}</div></div> })}</Modal>}
    {wait && <Waiting onClose={() => setWait(false)} />}{jump && <Jump nav={nav} onClose={() => setJump(false)} />}
  </div>
}

function Clock() {
  const { lang } = useApp(), [now, setNow] = useState(() => new Date())
  useEffect(() => { const h = setInterval(() => setNow(new Date()), 10e3); return () => clearInterval(h) }, [])
  const f = o => now.toLocaleString(lang === 'ar' ? 'ar-IQ-u-nu-latn' : 'en-GB', { timeZone: 'Asia/Baghdad', ...o })
  return <time className="clock" dateTime={now.toISOString()}><b>{f({ hour: 'numeric', minute: '2-digit', hour12: true })}</b><span>{f({ weekday: 'long', day: 'numeric', month: 'long' })}</span></time>
}

function UserMenu() {
  const { t, user, signOut, lang, setLang } = useApp(), [open, setOpen, box] = useMenu(), [pass, setPass] = useState(false), [pin, setPin] = useState(false)
  return <div className="usermenu" ref={box}>
    <button type="button" className="userbtn" aria-expanded={open} aria-label={t('menu_user')} onClick={() => setOpen(o => !o)}><Avatar user={user} /><span className="username"><b>{user.name}</b><small>{t('role_' + user.role)}</small></span><ChevronDown size={16} aria-hidden="true" /></button>
    {open && <div className="menu"><div className="menuhead"><b>{user.name}</b><small className="muted"><bdi>{user.username}</bdi>{t('sep')}{t('role_' + user.role)}</small></div>
      <button type="button" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}><Languages size={18} />{t('language')}</button>
      <button type="button" onClick={() => { setOpen(false); setPass(true) }}><KeyRound size={18} />{t('change_password')}</button>
      <button type="button" onClick={() => { setOpen(false); setPin(true) }}><Hash size={18} />{t('pin_own')}</button>
      <button type="button" className="out" onClick={signOut}><LogOut size={18} />{t('sign_out')}</button></div>}
    {pass && <PasswordForm onClose={() => setPass(false)} />}{pin && <PinForm onClose={() => setPin(false)} />}
  </div>
}

/** Finds a page, product or customer from anywhere. */
function Jump({ nav, onClose }) {
  const { t, catalog, can, nm, iqd } = useApp(), [q, setQ] = useState(''), go = useNavigate(), selling = useLocation().pathname === '/sell', text = q.trim()
  const open = to => { onClose(); go(to) }
  const pages = nav.filter(n => !text || t(n[1]).toLowerCase().includes(text.toLowerCase()))
  const goods = text ? catalog.products.filter(p => matches(p, text)).slice(0, 6) : [], people = text && can('customers.view') ? catalog.customers.filter(c => `${c.name} ${c.phone}`.toLowerCase().includes(text.toLowerCase())).slice(0, 4) : []
  const item = p => !selling && can('products.view') ? `/products?open=${p.id}` : `/sell?add=${p.id}`
  const first = goods[0] ? item(goods[0]) : people[0] ? `/customers?open=${people[0].id}` : pages[0]?.[0]
  return <Modal title={t('jump')} onClose={onClose}><form onSubmit={e => { e.preventDefault(); if (first) open(first) }}><div className="search plainsearch"><Search size={20} aria-hidden="true" /><input data-first type="search" value={q} onChange={e => setQ(e.target.value)} aria-label={t('jump')} autoComplete="off" /></div></form>
    {!!goods.length && <><h3>{t('products')}</h3><ul>{goods.map(p => <li key={p.id}><button type="button" className="lines-link asbtn" onClick={() => open(item(p))}><Thumb p={p} size={40} /><span><b>{nm(p)}</b><small className={p.stock <= 0 ? 'out' : ''}>{p.stock <= 0 ? t('out') : t('left_n', { n: p.stock })}</small></span><b className="num">{iqd(p.price)}</b></button></li>)}</ul></>}
    {!!people.length && <><h3>{t('customers')}</h3><ul>{people.map(c => <li key={c.id}><button type="button" className="lines-link asbtn" onClick={() => open(`/customers?open=${c.id}`)}><span><b>{c.name}</b><small><bdi>{c.phone}</bdi></small></span></button></li>)}</ul></>}
    {!!pages.length && <><h3>{t('jump_pages')}</h3><div className="jumppages">{pages.map(([to, k, I]) => <button type="button" className="chip" key={to} onClick={() => open(to)}><I size={17} aria-hidden="true" />{t(k)}</button>)}</div></>}
    {!pages.length && !goods.length && !people.length && <p className="muted">{t('none_found')}</p>}</Modal>
}

function Waiting({ onClose }) {
  const { t, queue, iqd, when, refresh, dropWaiting, user } = useApp(), others = s => s.user_id && s.user_id !== user.id
  return <Modal title={t('waiting', { n: queue.length })} onClose={onClose} foot={<Btn onClick={refresh}>{t('send_now')}</Btn>}>
    {queue.some(q => q.error) && <p>{t('stuck_text')}</p>}
    <ul className="plain">{queue.map(({ sale, at, error }) => <li key={sale.uuid}><span>{when(at)}{others(sale) && <small className="muted block">{t('waits_for', { x: sale.user_name || '' })}</small>}</span><b>{iqd(sale.payments.cash + sale.payments.card + sale.payments.credit)}</b>{error && !others(sale) && <Btn kind="quiet danger" onClick={() => confirm(t('delete_ask')) && dropWaiting(sale.uuid)}>{t('delete')}</Btn>}</li>)}</ul>
  </Modal>
}

function Door() {
  const { t, phase, status, enter, fail, lang, setLang } = useApp(), setup = phase === 'setup'
  const [f, setF] = useState({ name: '', username: '', password: '', code: '' }), [busy, setBusy] = useState(false)
  // People who can use a PIN on this device, the one chosen, and whether to ask for a password instead.
  const [people, setPeople] = useState(status?.people || []), [who, setWho] = useState(null), [typed, setTyped] = useState(false)
  const load = () => get('/status').then(s => setPeople(s.people || [])).catch(() => {})
  useEffect(() => { if (!setup) load() }, [])
  const on = k => v => setF(s => ({ ...s, [k]: v })), quick = !setup && !typed && people.length > 0, person = quick && (who || (people.length === 1 && people[0]))
  const go = async e => { e.preventDefault(); setBusy(true); try { await post(setup ? '/setup' : '/login', f); await enter() } catch (x) { fail(x) } setBusy(false) }
  const goPin = async pin => { try { await post('/login/pin', { user_id: person.id, pin }); await enter() } catch (x) { fail(x); if (x.status && x.code !== 'wrong_pin') { setWho(null); await load() } } }
  const language = <button type="button" className="btn quiet" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}><Languages size={18} />{t('language')}</button>
  return <div className="door"><div className="doormark"><Mark size={168} color="var(--brand)" /><div className="word">هدايا هوم</div></div>
    {quick ? <div className="doorbox">
      {person ? <><div className="doorwho"><Avatar user={person} big /><h1><bdi>{person.name}</bdi></h1></div><PinPad key={person.id} label={t('pin_enter')} onDone={goPin} /></>
        : <><h1>{t('who_are_you')}</h1><ul className="doorpeople">{people.map(p => <li key={p.id}><button type="button" onClick={() => setWho(p)}><Avatar user={p} /><span><b><bdi>{p.name}</bdi></b><small>{t('role_' + p.role)}</small></span></button></li>)}</ul></>}
      {person && people.length > 1 && <Btn kind="quiet" icon={Users} onClick={() => setWho(null)}>{t('other_name')}</Btn>}
      <Btn kind="quiet" icon={KeyRound} onClick={() => setTyped(true)}>{t('use_password')}</Btn>{language}</div>
    : <form className="doorbox" onSubmit={go}><h1>{t(setup ? 'setup_title' : 'sign_in')}</h1>{setup && <p className="muted">{t('setup_text')}</p>}
      {setup && status?.needsCode && <Field label={t('setup_code')}><Text value={f.code} onChange={on('code')} required /></Field>}
      {setup && <Field label={t('your_name')}><Text value={f.name} onChange={on('name')} required /></Field>}
      <Field label={t('username')}><Text value={f.username} onChange={on('username')} required dir="ltr" autoComplete="username" autoCapitalize="none" /></Field>
      <Field label={t('password')} hint={setup ? t('password_hint') : null}><Text value={f.password} onChange={on('password')} required type="password" dir="ltr" autoComplete={setup ? 'new-password' : 'current-password'} /></Field>
      <button className="btn money" disabled={busy}>{t(setup ? 'create_account' : 'sign_in')}</button>
      {typed && people.length > 0 && <Btn kind="quiet" icon={Hash} onClick={() => { setTyped(false); setWho(null) }}>{t('use_pin')}</Btn>}
      {language}
    </form>}</div>
}
