import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import JsBarcode from 'jsbarcode'
import { readBarcodes, prepareZXingModule } from 'zxing-wasm/reader'
import { barWidthMm } from '../shared/print.js'

test('a sticker drawn at real printer dots reads back as the same code', async () => {
  prepareZXingModule({ overrides: { wasmBinary: (await readFile('node_modules/zxing-wasm/dist/reader/zxing_reader.wasm')).buffer } })
  for (const code of ['2000000004', '2000000440']) {
    const out = {}; JsBarcode(out, code, { format: 'CODE128' })
    const bits = out.encodings[0].data, dots = barWidthMm(code, 40) * 8, W = 40 * 8, left = Math.round((W - bits.length * dots) / 2)
    const rects = [...bits].map((b, i) => b === '1' ? `<rect x="${left + i * dots}" y="100" width="${dots}" height="60"/>` : '').join('')
    const png = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="200"><rect width="${W}" height="200" fill="#fff"/>${rects}</svg>`)).png().toBuffer()
    const [hit] = await readBarcodes(new Blob([png]))
    assert.equal(hit?.text, code)
  }
})
