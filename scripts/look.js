// Opens every page at several sizes in both languages, reports anything too wide and any console error, and saves pictures.
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
const [url, user, pass, out, port = '9334', sizes = '360x760,820x1100,1366x768', lang = 'ar', only = ''] = process.argv.slice(2), dir = mkdtempSync(path.join(os.tmpdir(), 'hh-'))
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, 'about:blank'], { stdio: 'ignore' })
const nap = ms => new Promise(r => setTimeout(r, ms))
setTimeout(() => { console.error('took too long'); chrome.kill(); process.exit(1) }, 58000).unref()
let tab; for (let i = 0; i < 60 && !tab; i++) { await nap(200); tab = await fetch(`http://127.0.0.1:${port}/json`).then(r => r.json()).then(l => l.find(x => x.type === 'page')).catch(() => null) }
const ws = new WebSocket(tab.webSocketDebuggerUrl), wait = new Map(); let n = 0, where = ''
await new Promise(r => { ws.onopen = r })
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === 'Runtime.exceptionThrown') console.log('ERROR', where, d.params.exceptionDetails.exception?.description?.slice(0, 300)); if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') console.log('console', where, JSON.stringify(d.params.args[0]?.value)?.slice(0, 200)); wait.get(d.id)?.(d.result ?? d) }
const cdp = (method, params = {}) => new Promise(r => { wait.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })) })
const js = async e => (await cdp('Runtime.evaluate', { expression: `(async()=>{${e}})()`, awaitPromise: true, returnByValue: true })).result?.value
await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.lang='${lang}'` }); await cdp('Page.navigate', { url }); await nap(1200)
const signed = await js(`return await fetch('/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:${JSON.stringify(user)},password:${JSON.stringify(pass)}})}).then(async r=>r.status+' '+(r.ok?'':await r.text()),e=>String(e))`)
if (!/^200/.test(signed)) { console.error('sign-in failed:', signed); chrome.kill(); process.exit(1) }
for (const size of sizes.split(',')) {
  const [width, height] = size.split('x').map(Number)
  await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 900 })
  for (const p of only ? only.split(',') : ['dashboard', 'sell', 'sales', 'drawer', 'customers', 'products', 'stock', 'labels', 'suppliers', 'expenses', 'reports', 'users', 'settings']) {
    where = `${lang} ${size} /${p}`
    const [page, down] = p.split('~') // products~900 scrolls down 900 before the picture
    await cdp('Page.navigate', { url: `${url}/${page}` }); await nap(750)
    if (page === 'labels') { await js(`const i=document.querySelector('.search input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'2000000430');i.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,150));document.querySelector('.picklist button')?.click();await new Promise(r=>setTimeout(r,150))`) }
    if (page === 'users') await js(`document.querySelectorAll('.person')[1]?.click();await new Promise(r=>setTimeout(r,300))`)
    const wide = await js(`const s=document.querySelector('.content');return s?[document.documentElement.scrollWidth-innerWidth,s.scrollWidth-s.clientWidth,...[...s.querySelectorAll('button,b,h1,h2,dt,dd')].filter(e=>e.scrollWidth>e.clientWidth+2&&e.clientWidth).map(e=>e.className+':'+e.innerText.slice(0,20))]:['no page']`)
    if (wide?.some(x => x !== 0)) console.log('WIDE', where, JSON.stringify(wide))
    if (down) { await nap(400); await js(`document.querySelector('.content').scrollTop=${Number(down)}`); await nap(150) }
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(out, `${lang}-${width}-${p.replace(/[^a-z0-9]+/gi, '-')}.png`), Buffer.from(data, 'base64'))
  }
}
console.log('done', lang, sizes); await cdp('Browser.close'); process.exit(0)
