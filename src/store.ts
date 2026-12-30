import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import type { Line, Rect } from './core/geo'
import { makeNet, type Net } from './core/net'
import { Printer } from './core/printer'
import { getLang, onLang, setLang, t, type Lang } from './core/i18n'
import { desktop, http, plug, runner } from './platform'

const q = new URLSearchParams(location.search).get('host')
let host = q ?? localStorage.getItem('host') ?? ''
let net: Net = makeNet(host || '0.0.0.0', http)
const dev = localStorage.getItem('dev') ?? Math.random().toString(36).slice(2, 10); localStorage.setItem('dev', dev)
export const printer = new Printer({ net: () => net, runner: runner(() => net), dev, store: { get: k => localStorage.getItem('p.' + k), set: (k, v) => localStorage.setItem('p.' + k, v) } })
export const getHost = () => host
export function setHost(h: string) { net = makeNet(h, http); host = h; localStorage.setItem('host', h); printer.reset(); void printer.poll() }
export const usePrinter = () => useSyncExternalStore(printer.subscribe, printer.get)
/** English unless the device speaks Serbian or a close relative; the choice in the settings wins. */
export function applyLang(l: Lang) { setLang(l); document.documentElement.lang = l === 'sr' ? 'sr-Latn' : 'en'; desktop?.lang(l); void plug?.lang({ lang: l }) }
applyLang((localStorage.getItem('lang') as Lang | null) ?? (/^(sr|hr|bs|sh|cnr)\b/.test(navigator.language) ? 'sr' : 'en'))
/** Runs a command; if it is not allowed, says why. */
export async function act(f: () => unknown) { try { await f() } catch (e) { toast.error(t(e instanceof Error ? e.message : String(e))) } }
export function startPolling() {
  let t: ReturnType<typeof setTimeout>, off = false
  const go = async () => { if (host) await printer.poll(); if (!off) t = setTimeout(go, printer.get().busy || printer.get().other ? 1000 : 2000) }
  void go(); return () => { off = true; clearTimeout(t) }
}

// ---------------------------------------------------------------- saved drawings
export interface Saved { id: string; name: string; when: number; lines: Line[]; box: Rect }
function db() { return new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('plot', 1); r.onupgradeneeded = () => r.result.createObjectStore('art', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) }) }
async function tx<T>(m: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) { const d = await db(); try { return await new Promise<T>((ok, no) => { const r = f(d.transaction('art', m).objectStore('art')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) }) } finally { d.close() } }
export const saved = { all: async () => (await tx('readonly', s => s.getAll() as IDBRequest<Saved[]>)).sort((a, b) => b.when - a.when), put: (a: Saved) => tx('readwrite', s => s.put(a)), del: (id: string) => tx('readwrite', s => s.delete(id)) }
export const useLanguage = () => useSyncExternalStore(onLang, getLang)
