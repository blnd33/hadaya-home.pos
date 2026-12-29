// Prints the real receipt and sticker screens to PDF through Chrome, to check paper sizes. Needs the practice server.
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
const [url, user, pass, out] = process.argv.slice(2), dir = mkdtempSync(path.join(os.tmpdir(), 'hh-'))
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=9333', `--user-data-dir=${dir}`, '--window-size=1300,900', 'about:blank'], { stdio: 'ignore' })
const nap = ms => new Promise(r => setTimeout(r, ms))
setTimeout(() => { console.error('took too long'); chrome.kill(); process.exit(1) }, 50000).unref()
let tab; for (let i = 0; i < 60 && !tab; i++) { await nap(200); tab = await fetch('http://127.0.0.1:9333/json').then(r => r.json()).then(l => l.find(x => x.type === 'page')).catch(() => null) }
const ws = new WebSocket(tab.webSocketDebuggerUrl), wait = new Map(); let n = 0
await new Promise(r => { ws.onopen = r }); ws.onmessage = m => { const d = JSON.parse(m.data); wait.get(d.id)?.(d.result ?? d) }
const cdp = (method, params = {}) => new Promise(r => { wait.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })) })
const js = async e => (await cdp('Runtime.evaluate', { expression: `(async()=>{${e}})()`, awaitPromise: true, returnByValue: true })).result?.value
await cdp('Page.enable'); await cdp('Page.navigate', { url }); await nap(1500)
await js(`await fetch('/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:${JSON.stringify(user)},password:${JSON.stringify(pass)}})})`)
await cdp('Page.navigate', { url: url + '/settings' }); await nap(1800)
await js(`window.print = () => {}; [...document.querySelectorAll('.seg button')].find(b => b.innerText === 'الطباعة').click()`); await nap(300)
for (const [name, text] of [['receipt', 'طباعة فاتورة تجريبية'], ['sticker', 'طباعة ملصق تجريبي']]) {
  await js(`[...document.querySelectorAll('button')].find(b => b.innerText.includes('${text}')).click()`); await nap(700)
  const { data } = await cdp('Page.printToPDF', { preferCSSPageSize: true, printBackground: true })
  const pdf = Buffer.from(data, 'base64'); writeFileSync(path.join(out, name + '.pdf'), pdf)
  const box = pdf.toString('latin1').match(/MediaBox\s*\[([^\]]+)\]/)[1].trim().split(/\s+/).map(v => (v * 25.4 / 72).toFixed(1))
  console.log(name, 'pages', (pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length, 'mm', box.slice(2).join(' x '))
}
await cdp('Browser.close'); process.exit(0)
