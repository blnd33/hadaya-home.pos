import { useEffect, useMemo, useState } from 'react'
import { UserPlus, LayoutDashboard, ShoppingBag, ReceiptText, Wallet, Users, Package, Boxes, Truck, Banknote, ChartColumn, ShieldCheck, Settings as Cog, Check, Minus, ArrowRight, RotateCcw } from 'lucide-react'
import { useApp, useLoad, money } from '../store.jsx'
import { Page, Panel, Btn, Field, Text, Num, Seg, Loading, Avatar, Empty, PinInput, Check as Tick } from '../ui.jsx'
import { post, put } from '../api.js'
import { PAGES, ROLES, ALL, SENSITIVE, cleanPerms, makeCan } from '../../../shared/permissions.js'

const ICONS = { dashboard: LayoutDashboard, sell: ShoppingBag, sales: ReceiptText, drawer: Wallet, customers: Users, products: Package, stock: Boxes, suppliers: Truck, expenses: Banknote, reports: ChartColumn, users: ShieldCheck, settings: Cog }
const CORE = ['view', 'add', 'edit', 'delete'], GROUPS = ['daily', 'goods', 'money', 'system']
/** A job's permissions, as far as the person giving them has them. */
const preset = (role, by, can) => ({ role, perms: cleanPerms(ROLES[role].perms).filter(x => by.role === 'admin' || can(x)), max_discount: Math.min(ROLES[role].max_discount, by.max_discount) })
const fresh = (by, can) => ({ name: '', username: '', password: '', active: 1, has_pin: false, pin_drawer: true, ...preset('cashier', by, can) })

export default function People() {
  const { t, can, user } = useApp(), l = useLoad('/users', { keep: true }), [tab, setTab] = useState('people'), [pick, setPick] = useState(null), [dirty, setDirty] = useState(false)
  const choose = p => { if (dirty && !confirm(t('discard_ask'))) return; setDirty(false); setPick(p) }
  const current = pick === 'new' ? null : l.data?.find(u => u.id === pick)
  return <Page className={pick ? 'picking' : ''} title={t('users')} actions={<><Seg label={t('users')} value={tab} onChange={v => { if (dirty && !confirm(t('discard_ask'))) return; setDirty(false); setTab(v) }} options={[['people', t('people')], ['who', t('who_can')]]} />{can('users.add') && <Btn icon={UserPlus} onClick={() => { setTab('people'); choose('new') }}>{t('add_user')}</Btn>}</>}>
    {!l.data ? <Loading of={l} /> : tab === 'who' ? <WhoCan people={l.data} /> : <div className={`people ${pick ? 'picked' : ''}`}>
      <div className="panel peoplelist"><ul>{l.data.map(u => <li key={u.id}><button type="button" className="person" aria-current={pick === u.id} onClick={() => pick !== u.id && choose(u.id)}><Avatar user={u} /><span><b>{u.name}</b><small>{t('role_' + u.role)}{u.custom && `${t('sep')}${t('custom')}`}</small></span>{!u.active ? <span className="tag bad">{t('inactive')}</span> : u.id === user.id && <span className="tag ok">{t('you')}</span>}</button></li>)}</ul></div>
      {pick ? <Editor key={pick} start={current || fresh(user, can)} setDirty={setDirty} onBack={() => choose(null)} onSaved={async id => { setDirty(false); await l.reload(); setPick(id) }} /> : <div className="editor"><section className="panel"><Empty>{t('pick_person')}</Empty></section></div>}
    </div>}
  </Page>
}

function Editor({ start, onSaved, onBack, setDirty }) {
  const { t, user, can, fail, say, when, refresh } = useApp(), isNew = !start.id, [f, setF] = useState({ ...start, password: '', pin: '', remove_pin: false }), [busy, setBusy] = useState(false)
  const self = start.id === user.id, boss = user.role === 'admin'
  // The same rules the server applies: only the owner manages owners, and nobody manages someone with more access.
  const above = !boss && !isNew && (start.role === 'admin' || !start.perms.every(x => can(x)) || start.max_discount > user.max_discount)
  const locked = !boss && (self || above || (!isNew && !can('users.edit'))), owner = f.role === 'admin'
  const have = useMemo(() => new Set(owner ? ALL : f.perms), [f.perms, owner]), custom = !owner && f.perms.join() !== cleanPerms(ROLES[f.role].perms).join()
  const changed = JSON.stringify([f.pin, f.remove_pin, f.pin_drawer, f.name, f.username, f.password, f.role, f.active, f.perms, f.max_discount]) !== JSON.stringify(['', false, start.pin_drawer, start.name, start.username, '', start.role, start.active, start.perms, start.max_discount])
  useEffect(() => { setDirty(changed) }, [changed])
  const on = k => v => setF(s => ({ ...s, [k]: v }))
  const role = r => setF(s => ({ ...s, ...preset(r, user, can) }))
  /** Turning an action on opens its page; closing a page turns off everything in it. */
  const flip = (page, a) => setF(s => {
    const x = `${page.id}.${a}`, next = new Set(s.perms)
    if (next.has(x)) { next.delete(x); if (a === 'view') page.actions.forEach(y => next.delete(`${page.id}.${y}`)) } else { next.add(x); next.add(`${page.id}.view`) }
    return { ...s, perms: cleanPerms([...next]) }
  })
  const group = g => { const names = PAGES.filter(p => p.group === g).flatMap(p => p.actions.map(a => `${p.id}.${a}`)).filter(x => boss || can(x)); setF(s => ({ ...s, perms: cleanPerms([...s.perms, ...names]) })) }
  const save = async () => { setBusy(true); try { const body = { ...f, max_discount: f.max_discount || 0 }, r = isNew ? await post('/users', body) : await put(`/users/${start.id}`, body); say(t('saved')); if (self) refresh(); await onSaved(r.id); setF(s => ({ ...s, password: '', pin: '', remove_pin: false, has_pin: s.remove_pin ? false : s.has_pin || !!s.pin })) } catch (e) { fail(e) } setBusy(false) }
  const box = (page, a, core) => { const x = `${page.id}.${a}`; return <label key={a} className={`perm ${core ? 'core' : ''}`}><input type="checkbox" className="switch" checked={have.has(x)} disabled={locked || owner || (!boss && !can(x))} onChange={() => flip(page, a)} /><span>{t(core ? `p_${a}` : `p_${x}`)}</span>{!core && SENSITIVE.includes(x) && <small className="tag">{t('sensitive')}</small>}</label> }

  return <form className="editor" onSubmit={e => { e.preventDefault(); save() }}>
    <Btn kind="quiet personback" icon={ArrowRight} onClick={onBack}>{t('back')}</Btn>
    <section className="panel idcard"><Avatar user={{ ...f, name: f.name || '؟' }} big /><div><h2>{f.name || t('new_user')}</h2><p className="muted">{t('role_' + f.role)}</p></div>
      {!isNew && <dl><div><dt>{t('last_seen')}</dt><dd>{start.last_login ? when(start.last_login) : t('never')}</dd></div>{'sold' in start && <div><dt>{t('sold_30')}</dt><dd className="num">{money(start.sold)}</dd></div>}</dl>}</section>
    {locked && <p className="notice">{t(self ? 'self_edit' : 'not_yours')}</p>}
    <Panel title={t('account')}><fieldset disabled={locked}><div className="form">
      <Field label={t('name')}><Text value={f.name} onChange={on('name')} required /></Field><Field label={t('username')}><Text dir="ltr" autoCapitalize="none" value={f.username} onChange={on('username')} required /></Field>
      <Field label={t(isNew ? 'password' : 'new_password')} hint={t('password_hint')}><Text type="password" dir="ltr" autoComplete="new-password" required={isNew} value={f.password} onChange={on('password')} /></Field>
      <Field label={t('pin_optional')} hint={t(f.has_pin && !f.remove_pin ? 'pin_has' : 'pin_hint')}><PinInput value={f.pin} disabled={f.remove_pin} onChange={on('pin')} /></Field>
      {(f.has_pin || f.pin) && !f.remove_pin && <Tick label={t('pin_drawer')} value={f.pin_drawer} onChange={on('pin_drawer')} />}{f.has_pin && <Tick label={t('pin_remove')} value={f.remove_pin} onChange={v => setF(s => ({ ...s, remove_pin: v, pin: '' }))} />}
      {!isNew && !self && <label className="check"><input type="checkbox" className="switch" checked={!!f.active} onChange={e => on('active')(e.target.checked ? 1 : 0)} /><span>{t('can_sign_in')}</span></label>}
    </div></fieldset></Panel>
    <Panel title={t('pick_role')}><p className="muted">{t('pick_role_hint')}</p><div className="roles">{Object.keys(ROLES).filter(r => boss || r !== 'admin').map(r => <button type="button" key={r} className="role" disabled={locked} aria-pressed={f.role === r} onClick={() => role(r)}><b>{t('role_' + r)}</b><small>{t('rd_' + r)}</small></button>)}</div></Panel>
    <Panel flush title={<>{t('permissions')}{f.name && <>: <bdi>{f.name}</bdi></>}</>} link={<span className="muted">{custom && <><span className="tag warn">{t('custom')}</span> </>}{t('n_allowed', { a: have.size, b: ALL.length })}</span>}>
      {owner ? <p className="pad muted">{t('admin_all')}</p> : <>
        <div className="permhead" aria-hidden="true"><span>{t('page')}</span>{CORE.map(a => <span key={a}>{t('p_' + a)}</span>)}<span>{t('more_actions')}</span></div>
        {GROUPS.map(g => <div key={g} role="group" aria-label={t('g_' + g)}><h3 className="permgroup">{t('g_' + g)}{!locked && <button type="button" onClick={() => group(g)}>{t('allow_all')}</button>}</h3>
          {PAGES.filter(p => p.group === g).map(p => { const I = ICONS[p.id]; return <div key={p.id} role="group" aria-label={t(p.id)} className={`permrow ${have.has(p.id + '.view') ? '' : 'closed'}`}><span className="permpage"><I size={20} aria-hidden="true" />{t(p.id)}</span>
            {CORE.map(a => p.actions.includes(a) ? box(p, a, true) : <span key={a} className="perm core gap" aria-hidden="true"><Minus size={14} color="var(--cream-300)" /></span>)}
            <span className="extras">{p.actions.filter(a => !CORE.includes(a)).map(a => box(p, a))}</span></div> })}</div>)}</>}
    </Panel>
    {!owner && have.has('expenses.add') && !have.has('expenses.all') && !have.has('drawer.view') && <p className="notice">{t('expense_needs')}</p>}
    {!owner && have.has('sell.view') && <Panel><fieldset disabled={locked}><div className="form"><Field label={t('max_discount')} hint={t('max_discount_hint')}><Num value={f.max_discount} onChange={v => on('max_discount')(v === '' ? '' : Math.min(v, user.max_discount))} /></Field></div></fieldset></Panel>}
    {(changed || isNew) && !locked && <div className="savebar"><p>{!isNew && <><bdi>{f.name}</bdi>: </>}{t(isNew ? 'new_user' : 'unsaved')}</p>{custom && <Btn kind="quiet" icon={RotateCcw} onClick={() => role(f.role)}><span className="wideonly">{t('back_to_role')}</span></Btn>}{!isNew && <Btn kind="quiet" onClick={() => setF({ ...start, password: '', pin: '', remove_pin: false })}>{t('discard')}</Btn>}<button className="btn" disabled={busy}>{t('save')}</button></div>}
  </form>
}

/** Everyone side by side, one page per row. */
function WhoCan({ people }) {
  const { t } = useApp(), cans = people.map(makeCan)
  return <div className="panel flush whocan"><table className="table keep"><thead><tr><th>{t('page')}</th>{people.map(u => <th key={u.id}><span className="who"><Avatar user={u} /><span><b>{u.name}</b><small>{t('role_' + u.role)}</small></span></span></th>)}</tr></thead>
    <tbody>{PAGES.map(p => <tr key={p.id}><td><b>{t(p.id)}</b></td>{people.map((u, i) => { const names = p.actions.map(a => `${p.id}.${a}`).filter(x => cans[i](x)), k = !names.length ? 'none' : names.length === p.actions.length ? 'full' : 'part'; return <td key={u.id}><span className={`grant ${k}`} title={names.map(x => { const a = x.split('.')[1]; return t(CORE.includes(a) ? `p_${a}` : `p_${x}`) }).join(t('sep'))}>{k === 'full' ? <Check size={17} aria-hidden="true" /> : k === 'part' ? <Minus size={17} aria-hidden="true" /> : null}{t(k)}{k === 'part' && <bdi className="num"> {names.length}/{p.actions.length}</bdi>}</span></td> })}</tr>)}</tbody></table></div>
}
