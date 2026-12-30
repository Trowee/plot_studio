import { t } from './core/i18n'
import { Capacitor, SystemBars, SystemBarsStyle, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { webHttp, type Http, type Net } from './core/net'
import { JsRunner, type Job, type Runner, type RunStatus } from './core/runner'

declare const __VERSION__: string
export const VERSION = __VERSION__
/** GitHub, because the bot protection on our own server answers apps with a web page. */
const REPO = 'https://api.github.com/repos/Trowee/plot_studio/releases/latest'
export interface Release { version: string; tag: string; notes: string; apk: string | null }

interface Desktop {
  http: Http; ips(): Promise<string[]>; awake(on: boolean): void; lang(l: string): void; install(tag: string): Promise<void>; progress(f: (p: number) => void): () => void
}
interface PlotPlugin {
  http(o: { method: string; url: string; body: string | null; ms: number }): Promise<{ status: number; body: string }>
  ips(): Promise<{ ips: string[] }>
  start(o: { job: string }): Promise<void>; want(o: { want: string }): Promise<void>; update(o: { g: string[]; re: string[]; lift: string }): Promise<void>
  status(): Promise<{ status: string | null }>
  install(o: { url: string }): Promise<void>
  back(): Promise<void>; lang(o: { lang: string }): Promise<void>
  addListener(e: 'progress', f: (d: { pct: number }) => void): Promise<PluginListenerHandle>
  addListener(e: 'back', f: () => void): Promise<PluginListenerHandle>
}
export const desktop = (globalThis as unknown as { desktop?: Desktop }).desktop
export const plug = Capacitor.getPlatform() === 'android' ? registerPlugin<PlotPlugin>('Plot') : null
export const KIND = desktop ? 'desktop' : plug ? 'android' : 'web'

export const http: Http = desktop ? desktop.http : plug ? (method, url, body, ms) => plug.http({ method, url, body, ms }) : webHttp
export const ips = async () => desktop ? desktop.ips() : plug ? (await plug.ips()).ips : []

/** On the phone an Android service runs the job, so drawing goes on with the screen off. */
export function runner(net: () => Net): Runner {
  if (!plug) return new JsRunner(net, on => desktop?.awake(on))
  return {
    start: (j: Job) => plug.start({ job: JSON.stringify(j) }), want: want => plug.want({ want }), update: (g, re, lift) => plug.update({ g, re, lift }),
    status: async () => { const s = (await plug.status()).status; return s ? JSON.parse(s) as RunStatus : null },
  }
}
const num = (v: string) => v.replace(/^v/, '').split('.').map(Number)
export const newer = (a: string, b: string) => { const x = num(a), y = num(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false }
/** Returns a newer version or null. */
export async function checkUpdate(): Promise<Release | null> {
  const r = await http('GET', REPO, null, 10000)
  if (r.status === 404) return null
  if (r.status !== 200) throw Error(t('The update server is not responding'))
  let d; try { d = JSON.parse(r.body) } catch { throw Error(t('The update server is not responding')) }
  const tag = String(d.tag_name)
  if (!/^v\d+\.\d+\.\d+$/.test(tag) || !newer(tag, VERSION)) return null
  const apk = (d.assets as { name: string; browser_download_url: string }[]).find(a => a.name.endsWith('.apk'))
  if (plug && !apk) return null                                                             // a Windows-only release
  return { version: tag.slice(1), tag, notes: String(d.body ?? ''), apk: apk?.browser_download_url ?? null }
}
export async function installUpdate(r: Release, on: (pct: number) => void) {
  if (desktop) { const off = desktop.progress(on); try { await desktop.install(r.tag) } finally { off() } }
  else if (plug && r.apk) { const h = await plug.addListener('progress', d => on(d.pct)); try { await plug.install({ url: r.apk }) } finally { void h.remove() } }
  else throw Error(t('Updates only work in the installed app'))
}
export const onBack = (f: () => void) => { if (plug) void plug.addListener('back', f) }
/** The status bar icons follow the theme of the app. */
export const bars = (dark: boolean) => { if (plug) void SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }) }
export const leave = () => void plug?.back()

/** Looks for Moonraker on the local network (ports 80 and 7125). */
export async function scan(known: string, on: (done: number, all: number) => void): Promise<string[]> {
  const own = await ips(), pre = new Set<string>()
  for (const ip of [...own, known]) { const m = ip.match(/^(10|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d+(?:\.\d+)?/); if (m) pre.add(ip.split(':')[0].split('.').slice(0, 3).join('.')) }
  if (!pre.size) throw Error(t('No local network found. Turn on Wi-Fi or type the address'))
  const todo = [...pre].slice(0, 4).flatMap(p => Array.from({ length: 254 }, (_, i) => `${p}.${i + 1}`)), all = todo.length, found: string[] = []; let done = 0
  await Promise.all(Array.from({ length: 48 }, async () => {
    for (let ip = todo.shift(); ip; ip = todo.shift()) {
      for (const h of [ip, ip + ':7125']) {
        const r = await http('GET', `http://${h}/server/info`, null, 1500).catch(() => null)
        if (r?.status === 200 && /klippy_state/.test(r.body)) { found.push(h); break }
      }
      on(++done, all)
    }
  }))
  return found
}
