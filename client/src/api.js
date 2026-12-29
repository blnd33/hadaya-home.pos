export class ApiError extends Error { constructor(status, code, detail) { super(code); this.status = status; this.code = code; this.detail = detail } }
export async function api(method, url, body, type) {
  let r
  try {
    r = await fetch('/api' + url, { method, signal: AbortSignal.timeout(20000), headers: body === undefined ? {} : { 'content-type': type || 'application/json' }, body: body === undefined ? undefined : type ? body : JSON.stringify(body) })
  } catch { throw new ApiError(0, 'offline') }
  let data; try { data = await r.json() } catch { throw new ApiError(r.ok ? 502 : r.status, 'server_error') }
  if (!r.ok) throw new ApiError(r.status, data.error || 'server_error', data.detail)
  return data
}
export const get = u => api('GET', u), post = (u, b = {}) => api('POST', u, b), put = (u, b = {}) => api('PUT', u, b), del = u => api('DELETE', u)
