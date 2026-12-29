import { Stop } from './geo'

export interface Net { host: string; get(path: string, ms?: number): Promise<any>; post(path: string, body: unknown, ms?: number): Promise<any> }

/** "192.168.1.50", "stampac.local:7125" ili ceo URL -> osnova adrese. */
export function baseUrl(host: string) {
  const h = host.trim().replace(/\/+$/, '')
  if (!/^(https?:\/\/)?[\w.-]+(:\d+)?$/i.test(h)) throw new Stop('Adresa nije ispravna. Primer: 192.168.1.50')
  return /^https?:/i.test(h) ? h : 'http://' + h
}

/** Na računaru i telefonu zahtev šalje sama aplikacija (bez ograničenja browsera), u browseru fetch. */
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
    catch { throw new Stop(`Nema veze sa štampačem (${host})`) }
    const t = r.body
    if (r.status < 200 || r.status > 299) throw Object.assign(new Stop('Štampač: ' + klipperError(t)), { status: r.status })
    try { return JSON.parse(t).result } catch { throw new Stop('Na ovoj adresi nije Klipper štampač') }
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
