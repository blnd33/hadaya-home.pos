import test from 'node:test'
import assert from 'node:assert/strict'
import { barWidthMm, code128Modules, receiptPaper } from '../shared/print.js'

test('a 10-digit code needs 90 modules', () => assert.equal(code128Modules('2000000004'), 90))
test('letters take one symbol each', () => assert.equal(code128Modules('AB'), 68 - 11))
test('bars on a 40 mm sticker are whole printer dots and leave quiet space', () => {
  const w = barWidthMm('2000000004', 40)
  assert.equal(w, 0.25)
  assert.ok(90 * w + 20 * w <= 40)
})
test('a wider sticker gets thicker bars', () => assert.equal(barWidthMm('2000000004', 50), 0.375))
test('a code too long for the sticker is refused', () => assert.equal(barWidthMm('ABCDEFGHIJKLMNOPQRSTUVWXYZ', 25), null))
test('receipt text stays inside the printable width', () => {
  assert.deepEqual(receiptPaper(80), { paper: 80, printable: 72 })
  assert.deepEqual(receiptPaper(58), { paper: 58, printable: 48 })
})
