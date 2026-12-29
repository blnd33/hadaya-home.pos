// Sizes for thermal printers. 203 dpi heads print 8 dots per millimetre.
const DOT = 0.125
const QUIET = 20 // blank modules a scanner needs around the bars (10 each side)

export function code128Modules(code) {
  const s = String(code)
  const digits = /^\d+$/.test(s) && s.length >= 4
  const symbols = digits ? (s.length % 2 ? (s.length - 1) / 2 + 2 : s.length / 2) : s.length
  return 11 + symbols * 11 + 11 + 13
}

/** Thickest bar (whole printer dots, in mm) that fits the sticker, or null if the code is too long. */
export function barWidthMm(code, labelWidth) {
  const need = code128Modules(code) + QUIET
  for (const dots of [4, 3, 2]) if (need * dots * DOT <= labelWidth) return dots * DOT
  return null
}

/** 80 mm printers print 72 mm wide; 58 mm printers print 48 mm wide. */
export const receiptPaper = width => (Number(width) === 58 ? { paper: 58, printable: 48 } : { paper: 80, printable: 72 })
