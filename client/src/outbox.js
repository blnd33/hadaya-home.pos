/**
 * Sales made on this device that the server has not confirmed yet.
 * A sale leaves only after the server accepts it. One the server refuses stays, with the reason.
 * On a shared device each person's sales wait until that person is signed in.
 */
export function createOutbox(store, send) {
  let running = null
  const list = async () => (await store.all()).sort((a, b) => a.at - b.at)
  async function run(userId) {
    for (const entry of await list()) {
      if (userId && entry.sale.user_id && entry.sale.user_id !== userId) continue
      try { await send(entry.sale) } catch (e) {
        if (e.status >= 400 && e.status < 500 && ![401, 408, 429].includes(e.status)) { await store.put({ ...entry, error: e.code }); continue }
        return // no internet, signed out, or server trouble: try later
      }
      await store.remove(entry.sale.uuid)
    }
  }
  return {
    list,
    add: (sale, at = Date.now()) => store.put({ sale, at, error: null }),
    /** Sends what is waiting for this person. */
    flush: userId => (running ??= run(userId).finally(() => { running = null }))
  }
}
