// The shop's day runs on Baghdad time (UTC+3, no daylight saving). The database stores UTC.
export const OFFSET_HOURS = 3
const MS = OFFSET_HOURS * 3600e3
export const localDay = d => new Date(d.getTime() + MS).toISOString().slice(0, 10)
/** UTC range [start, end) covering local days `from`..`to` inclusive. */
export function dayRange(from, to) {
  const ok = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(Date.parse(s))
  const today = localDay(new Date())
  const a = ok(from) ? from : today, b = ok(to) ? to : a
  return [new Date(Date.parse(a) - MS), new Date(Date.parse(b) - MS + 86400e3)]
}
