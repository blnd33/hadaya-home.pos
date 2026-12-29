import test from 'node:test'
import assert from 'node:assert/strict'
import { createOutbox } from '../client/src/outbox.js'
import { createScanBuffer, latinDigits } from '../client/src/scan.js'

const memory = () => { const m = new Map(); return { all: async () => [...m.values()], put: async v => { m.set(v.sale.uuid, v) }, remove: async k => { m.delete(k) } } }
const sale = n => ({ uuid: 'u' + n })
const refuse = (status, code) => Object.assign(new Error(code), { status, code })

test('without internet a sale waits, then is sent when it returns', async () => {
  let online = false; const got = []
  const box = createOutbox(memory(), async s => { if (!online) throw refuse(0, 'offline'); got.push(s.uuid) })
  await box.add(sale(1)); await box.flush()
  assert.equal((await box.list()).length, 1)
  online = true; await box.flush()
  assert.deepEqual(got, ['u1']); assert.equal((await box.list()).length, 0)
})
test('waiting sales are sent in the order they were made', async () => {
  const got = [], box = createOutbox(memory(), async s => { got.push(s.uuid) })
  await box.add(sale(2), 20); await box.add(sale(1), 10); await box.flush()
  assert.deepEqual(got, ['u1', 'u2'])
})
test('a sale the server refuses is kept with its reason and does not block others', async () => {
  const got = [], box = createOutbox(memory(), async s => { if (s.uuid === 'u1') throw refuse(400, 'unknown_product'); got.push(s.uuid) })
  await box.add(sale(1), 1); await box.add(sale(2), 2); await box.flush()
  const left = await box.list()
  assert.deepEqual(got, ['u2']); assert.equal(left[0].sale.uuid, 'u1'); assert.equal(left[0].error, 'unknown_product')
})
test('being signed out keeps every sale waiting', async () => {
  const box = createOutbox(memory(), async () => { throw refuse(401, 'signed_out') })
  await box.add(sale(1)); await box.flush()
  assert.equal((await box.list())[0].error, null)
})
test('two sends at once send each sale once', async () => {
  let n = 0; const box = createOutbox(memory(), async () => { n++; await new Promise(r => setTimeout(r, 5)) })
  await box.add(sale(1)); await Promise.all([box.flush(), box.flush()])
  assert.equal(n, 1)
})
test('only the sales of the person signed in are sent', async () => {
  const kept = new Map(), sent = []
  const box = createOutbox({ all: async () => [...kept.values()], put: async v => { kept.set(v.sale.uuid, v) }, remove: async k => { kept.delete(k) } }, async s => { sent.push(s.uuid) })
  await box.add({ uuid: 'a', user_id: 1 }, 1); await box.add({ uuid: 'b', user_id: 2 }, 2)
  await box.flush(2)
  assert.deepEqual(sent, ['b']); assert.deepEqual([...kept.keys()], ['a'])
})
test('fast keys ending in Enter are a scan', () => {
  const b = createScanBuffer(); let t = 0, out = null
  for (const k of [...'2000000004', 'Enter']) out = b.feed({ key: k }, t += 8)
  assert.equal(out, '2000000004')
})
test('slow typing is not a scan', () => {
  const b = createScanBuffer(); let t = 0, out = null
  for (const k of [...'2000', 'Enter']) out = b.feed({ key: k }, t += 200)
  assert.equal(out, null)
})
test('a scan works when the keyboard is set to Arabic', () => {
  const b = createScanBuffer(); let t = 0, out
  for (const [key, code] of [['ش', 'KeyA'], ['١', 'Digit1'], ['٢', 'Digit2'], ['3', 'Digit3'], ['Enter', 'Enter']]) out = b.feed({ key, code }, t += 8)
  assert.equal(out, 'A123')
})
test('Arabic numbers typed in a field are understood', () => assert.equal(latinDigits('١٢٬٥٠٠'), '12,500'))
