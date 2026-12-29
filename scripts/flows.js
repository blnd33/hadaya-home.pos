// Clicks through the main jobs in a real browser on the PRACTICE server: product, drawer, sale, refund, delivery, new cashier and permissions.
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
const [url, user, pass] = process.argv.slice(2), dir = mkdtempSync(path.join(os.tmpdir(), 'hh-'))
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=9336', `--user-data-dir=${dir}`, '--window-size=1366,800', 'about:blank'], { stdio: 'ignore' })
const nap = ms => new Promise(r => setTimeout(r, ms))
setTimeout(() => { console.error('took too long'); chrome.kill(); process.exit(1) }, 55000).unref()
let tab; for (let i = 0; i < 60 && !tab; i++) { await nap(200); tab = await fetch('http://127.0.0.1:9336/json').then(r => r.json()).then(l => l.find(x => x.type === 'page')).catch(() => null) }
const ws = new WebSocket(tab.webSocketDebuggerUrl), wait = new Map(); let n = 0
await new Promise(r => { ws.onopen = r })
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === 'Runtime.exceptionThrown') console.log('ERROR', d.params.exceptionDetails.exception?.description?.slice(0, 300)); if (d.method === 'Page.javascriptDialogOpening') cdp('Page.handleJavaScriptDialog', { accept: true }); wait.get(d.id)?.(d.result ?? d) }
const cdp = (method, params = {}) => new Promise(r => { wait.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })) })
const js = async e => { const r = await cdp('Runtime.evaluate', { expression: `(async()=>{${e}})()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) console.log('FAILED STEP', e.slice(0, 90), r.exceptionDetails.exception?.description?.slice(0, 160)); return r.result?.value }
const HELP = `window.print=()=>{window.prints=(window.prints||0)+1};const T=()=>[...document.querySelectorAll('dialog[open]')].at(-1)||document;window.click=async s=>{const b=[...T().querySelectorAll('button')].find(b=>b.innerText.trim().startsWith(s)||b.ariaLabel===s);if(!b)throw Error('no button '+s);if(b.disabled)throw Error('disabled '+s);b.click();await new Promise(r=>setTimeout(r,450))};window.fill=async(l,v)=>{const f=[...T().querySelectorAll('label.field')].find(x=>x.firstElementChild.innerText.startsWith(l))?.querySelector('input')||T().querySelector('input[aria-label="'+l+'"]');if(!f)throw Error('no field '+l);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(f,v);f.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,60))};window.scan=async c=>{for(const k of [...c,'Enter'])document.body.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,250))};`
await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Page.addScriptToEvaluateOnNewDocument', { source: HELP })
const go = async p => { await cdp('Page.navigate', { url: url + p }); await nap(900) }
const cat = code => js(`const c=await fetch('/api/catalog').then(r=>r.json());const p=c.products.find(p=>p.barcode==='${code}');return p&&{stock:p.stock,cost:p.cost,img:p.image_ver,name:p.name_en}`)
let bad = 0; const is = (what, a, b) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) bad++; console.log(ok ? 'ok  ' : 'BAD ', what, ok ? '' : `got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`) }
const code = 'T' + Date.now().toString().slice(-7)
await go('/'); await js(`localStorage.lang='en'`); await go('/'); await js(`await fill('Username',${JSON.stringify(user)});await fill('Password',${JSON.stringify(pass)});await click('Sign in')`); await nap(700)
await go('/products')
await js(`await click('Add product');await fill('Arabic name','تجربة');await fill('English name','Test vase');await fill('Price','٢٠٠٠٠');await fill('Cost','8000');await fill('Barcode','${code}');await fill('Quantity','5');const c=document.createElement('canvas');c.width=c.height=900;c.getContext('2d').fillRect(0,0,900,900);const b=await new Promise(r=>c.toBlob(r));const d=new DataTransfer();d.items.add(new File([b],'p.png',{type:'image/png'}));const i=document.querySelector('dialog input[type=file]');i.files=d.files;i.dispatchEvent(new Event('change',{bubbles:true}));await new Promise(r=>setTimeout(r,500));await click('Save')`); await nap(500)
is('product added with photo and Arabic digits', await cat(code), { stock: 5, cost: 8000, img: 1, name: 'Test vase' })
await go('/stock')
await js(`await click('Receive goods');const i=document.querySelector('dialog .search input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'${code}');i.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,200));document.querySelector('dialog .results button').click();await new Promise(r=>setTimeout(r,200));await fill('Quantity','5');await fill('Cost each','10000');await click('Save delivery')`); await nap(300)
is('delivery adds stock and averages cost', await cat(code), { stock: 10, cost: 9000, img: 1, name: 'Test vase' })
await go('/sell')
await js(`await scan('${code}');await scan('${code}');await click('Hold')`); is('held cart empties the box', await js(`return document.querySelector('.lid strong').innerText`), '0')
await js(`await click('Held carts');document.querySelector('dialog .plain button').click();await new Promise(r=>setTimeout(r,250));await click('Add discount');await click('Percent');await fill('Percent','10');await click('Save')`)
is('10% off 40,000', await js(`return document.querySelector('.lid strong').innerText`), '36,000')
const made = () => js(`return (await fetch('/api/sales').then(r=>r.json())).length`), had = await made()
await js(`await click('Pay');await click('50,000');const b=[...document.querySelectorAll('dialog button')].find(b=>b.innerText.trim()==='Complete sale');for(let i=0;i<3;i++){b.click();await new Promise(r=>setTimeout(r,8))}`); await nap(500)
is('three quick presses record one sale', await made() - had, 1)
is('change shown and receipt printed', await js(`return [document.querySelector('.change.big strong').innerText,window.prints]`), ['14,000', 1])
await go('/sales'); await js(`document.querySelector('.rowopen').click();await new Promise(r=>setTimeout(r,500));await click('Refund');await fill('Quantity','1');await click('Refund')`); await nap(400)
is('refund puts one back', (await cat(code)).stock, 9)
is('refund is half of the discounted price', await js(`return (await fetch('/api/sales').then(r=>r.json()))[0].refunded`), 18000)
await js(`const cur=await fetch('/api/shifts/current').then(r=>r.json());if(!cur)await fetch('/api/shifts/open',{method:'POST',headers:{'content-type':'application/json'},body:'{"opening":1000}'})`)
await go('/drawer'); const exp = await js(`return (await fetch('/api/shifts/current').then(r=>r.json())).expected`)
await js(`await fill('Cash you counted','${exp + 250}');await click('Close drawer')`); await nap(400)
is('closing shows the difference', await js(`return document.querySelector('.due strong').innerText`), 'Extra 250')
const phone = '0770 ' + Date.now().toString().slice(-7)
const cu = 'c' + Date.now().toString().slice(-6)
await go('/users'); await js(`await click('Add user');await fill('Name','Cashier');await fill('Username','${cu}');await fill('Password','2');await fill('PIN (optional)','2468');await click('Stock keeper');await click('Cashier');const on=w=>[...document.querySelectorAll('.perm')].find(x=>x.innerText.startsWith(w)).querySelector('input').click();on('Refund items');await new Promise(r=>setTimeout(r,100));const exp=[...document.querySelectorAll('.permrow')].find(x=>x.innerText.startsWith('Expenses')).querySelector('input');if(exp.checked)exp.click();await new Promise(r=>setTimeout(r,100));await click('Save')`); await nap(500)
is('person saved with changed permissions', await js(`const u=(await fetch('/api/users').then(r=>r.json())).find(u=>u.username==='${cu}');return u&&[u.role,u.custom,u.perms.includes('sales.refund'),u.perms.some(p=>p.startsWith('expenses'))]`), ['cashier', true, true, false])
await go('/settings'); await js(`await fill('Phone','${phone}');await click('Save')`); await nap(400)
is('shop details saved', await js(`return (await fetch('/api/catalog').then(r=>r.json())).settings.phone`), phone)
await js(`await fetch('/api/logout',{method:'POST'});await fetch('/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:'${cu}',password:'2'})});await fetch('/api/logout',{method:'POST'})`)
const shot = async name => process.argv[5] && writeFileSync(path.join(process.argv[5], name + '.png'), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
const keys = pin => js(`for(const k of '${pin}'){await click(k)}await click('Confirm')`)
await go('/'); await shot('pin-door'); await keys('1111'); await nap(600); is('a wrong PIN is refused', await js(`return (await fetch('/api/me')).status`), 401)
await keys('2468'); await nap(900); is('a PIN signs in', await js(`return (await fetch('/api/me').then(r=>r.json())).username`), cu)
await go('/drawer'); await js(`await fill('Starting cash','5000');await click('Open drawer')`); await nap(300); await shot('pin-drawer'); await keys('2468'); await nap(700)
is('the drawer opens with the PIN', await js(`return (await fetch('/api/shifts/current').then(r=>r.json()))?.opening`), 5000)
await go('/'); is('cashier sees only allowed pages', await js(`return [...document.querySelectorAll('.sidelinks a')].map(a=>a.innerText.trim())`), ['Sell', 'Sales', 'Drawer', 'Customers', 'Settings'])
await go('/users'); is('a blocked page sends the cashier to selling', await js(`return location.pathname`), '/sell')
is('the server refuses it too', await js(`return [(await fetch('/api/users')).status,(await fetch('/api/reports?from=2026-01-01&to=2026-01-02')).status,(await fetch('/api/expenses?from=2026-01-01&to=2026-01-02')).status]`), [403, 403, 403])
is('photo shows on the product', await js(`const i=document.querySelector('.tile img');return !!i&&i.naturalWidth>0`), true)
console.log(bad ? `${bad} problems` : 'all jobs work'); await cdp('Browser.close'); process.exit(bad ? 1 : 0)
