// Makes the app icons from the logo shape. Run again only if the logo changes: node scripts/icons.js
import sharp from 'sharp'
import { writeFile } from 'node:fs/promises'
import { MARK } from '../shared/mark.js'
const svg = (size, part, bg, fg, r = 0) => {
  const k = size * part / 100, o = size * (1 - part) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" rx="${r}" fill="${bg}"/><path transform="translate(${o} ${o}) scale(${k})" fill="${fg}" d="${MARK}"/></svg>`
}
const O = '#F15A29', C = '#FAF6EE', out = 'client/public/'
const png = (name, ...a) => sharp(Buffer.from(svg(...a))).png().toFile(out + name)
await Promise.all([
  png('icon-192.png', 192, 0.66, O, C, 40), png('icon-512.png', 512, 0.66, O, C, 106),
  png('icon-maskable-512.png', 512, 0.52, O, C), png('apple-touch-icon.png', 180, 0.62, O, C),
  writeFile(out + 'favicon.svg', svg(64, 0.72, O, C, 14))
])
