const ARABIC = '٠١٢٣٤٥٦٧٨٩', PERSIAN = '۰۱۲۳۴۵۶۷۸۹'
export const latinDigits = s => String(s).replace(/[٠-٩]/g, d => ARABIC.indexOf(d)).replace(/[۰-۹]/g, d => PERSIAN.indexOf(d)).replace(/٬/g, ',')

/** Tells a barcode scanner (very fast keys, then Enter) apart from a person typing. */
export function createScanBuffer({ gap = 50, min = 3 } = {}) {
  let text = '', last = -Infinity
  return {
    /** Returns the scanned code on Enter, otherwise null. */
    feed({ key, code = '' }, time) {
      if (time - last > gap) text = ''
      if (key === 'Enter') { const out = text.length >= min ? text : null; text = ''; return out }
      if (key.length !== 1) return null
      last = time
      const k = latinDigits(key)
      text += /^[\x20-\x7e]$/.test(k) ? k : code.startsWith('Key') ? code.slice(3) : ''
      return null
    }
  }
}
