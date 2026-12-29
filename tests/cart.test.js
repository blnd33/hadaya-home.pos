import test from 'node:test'
import assert from 'node:assert/strict'
import { priceCart, refundAmount, changeDue } from '../shared/cart.js'
const L = (qty, price, discount = 0) => ({ qty, price, discount })

test('totals several lines', () => {
  assert.equal(priceCart({ lines: [L(2, 10000), L(1, 5000)] }).total, 25000)
})
test('takes a line discount off its own line', () => {
  const r = priceCart({ lines: [L(2, 10000, 3000), L(1, 5000)] })
  assert.deepEqual(r.lines.map(l => l.net), [17000, 5000])
})
test('percent discount is rounded to 250 dinars', () => {
  const r = priceCart({ lines: [L(1, 13000)], discount: { type: 'percent', value: 7 } }) // 910
  assert.equal(r.discount, 1000); assert.equal(r.total, 12000)
})
test('amount discount is taken exactly', () => {
  assert.equal(priceCart({ lines: [L(1, 13000)], discount: { type: 'amount', value: 600 } }).total, 12400)
})
test('discount never makes a total negative', () => {
  assert.equal(priceCart({ lines: [L(1, 1000, 5000)], discount: { type: 'amount', value: 900 } }).total, 0)
})
test('shared discount across lines adds up to the total exactly', () => {
  const r = priceCart({ lines: [L(1, 1000), L(1, 1000), L(1, 1000)], discount: { type: 'amount', value: 1000 } })
  assert.equal(r.lines.reduce((s, l) => s + l.net, 0), 2000)
})
test('refunding piece by piece returns exactly what was paid', () => {
  const a = refundAmount({ net: 10000, qty: 3, refunded: 0 }, 1)
  const b = refundAmount({ net: 10000, qty: 3, refunded: 1 }, 1)
  const c = refundAmount({ net: 10000, qty: 3, refunded: 2 }, 1)
  assert.equal(a + b + c, 10000)
})
test('change is what the customer handed over minus the cash part', () => {
  assert.equal(changeDue({ cash: 12000, tendered: 20000 }), 8000)
  assert.equal(changeDue({ cash: 12000, tendered: 5000 }), 0)
})
