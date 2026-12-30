import { t } from './i18n'
import { Stop } from './geo'

export interface Net { host: string; get(path: string, ms?: number): Promise<any>; post(path: string, body: unknown, ms?: number): Promise<any> }

/** "192.168.1.50", "printer.local:7125" or a full URL -> base address. */
export function baseUrl(host: string) {
  const h = host.trim().replace(/\/+$/, '')
  if (!/^(https?:\/\/)?[\w.-]+(:\d+)?$/i.test(h)) throw new Stop(t('That address is not valid. Example: 192.168.1.50'))
  return /^https?:/i.test(h) ? h : 'http://' + h
}

/** On a computer or phone the app itself sends the request (no browser limits), in a browser it is fetch. */
export type Http = (method: string, url: string, body: string | null, ms: number) => Promise<{ status: number; body: string }>
export const webHttp: Http = async (method, url, body, ms) => {
  const r = await fetch(url, { method, body, headers: body === null ? {} : { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(ms), cache: 'no-store' })
  return { status: r.status, body: await r.text() }
}

export function makeNet(host: string, http: Http = webHttp): Net {
  const base = baseUrl(host)
  const go = async (method: string, path: string, body: string | null, ms: number) => {
    let r: Awaited<ReturnType<Http>>
    try { r = await http(method, base + path, body, ms) }
    catch { throw new Stop(t('Cannot reach the printer ({0})', host)) }
    const b = r.body
    if (r.status < 200 || r.status > 299) throw Object.assign(new Stop(t('Printer: {0}', klipperError(b))), { status: r.status })
    try { return JSON.parse(b).result } catch { throw new Stop(t('There is no Klipper printer at this address')) }
  }
  return {
    host,
    get: (p, ms = 6000) => go('GET', p, null, ms),
    post: (p, b, ms = 180000) => go('POST', p, JSON.stringify(b), ms),
  }
}

export function klipperError(t: string) {
  const m = [...t.matchAll(/message['"]?: *['"]([^"'{}]{3,})/g)]
  return (m.length ? m[m.length - 1][1] : t.slice(0, 200)).replace(/\\n/g, ' ').trim()
}
