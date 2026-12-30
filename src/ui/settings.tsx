import { useEffect, useRef, useState } from 'react'
import { Search, Wifi } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { Switch } from '@/components/ui/switch'
import { baseUrl, makeNet } from '@/core/net'
import { LANGS, day, getLang, t } from '@/core/i18n'
import { DEFAULTS, type Settings } from '@/core/settings'
import { VERSION, http, scan } from '@/platform'
import { act, getHost, printer, setHost, applyLang, usePrinter } from '@/store'
import { Ask, Num, Pick } from './bits'
import { SoloSetup } from './draw'

export function Connection({ done }: { done?: () => void }) {
  const p = usePrinter(), [h, set] = useState(getHost()), [pct, setPct] = useState<number | null>(null), [found, setFound] = useState<string[]>([]), [err, setErr] = useState(''), busy = useRef(false)
  const use = async (host: string) => {
    if (busy.current) return; busy.current = true; setErr('')
    try {
      let a = host.trim(); baseUrl(a)
      try { await makeNet(a, http).get('/server/info', 5000) } catch (e) { if (/:\d+$/.test(a)) throw e; await makeNet(a + ':7125', http).get('/server/info', 5000).catch(() => { throw e }); a += ':7125' }
      set(a); setHost(a); toast.success(t('Printer connected')); done?.()
    } catch (e) { setErr(t((e as Error).message)) } finally { busy.current = false }
  }
  const find = async () => {
    setErr(''); setFound([]); setPct(0)
    try { const l = await scan(getHost(), (d, a) => setPct(Math.round(100 * d / a))); setFound(l); if (l.length === 1) await use(l[0]); else if (!l.length) setErr(t('No printer found. Check that it is on and on the same network')) } catch (e) { setErr(t((e as Error).message)) } finally { setPct(null) }
  }
  const lock = p.busy === 'Plotting'
  return (
    <form className="grid gap-3" onSubmit={e => { e.preventDefault(); void use(h) }}>
      <label className="grid gap-1.5 text-sm font-medium">{t('Printer address')}<Input value={h} disabled={lock} onChange={e => set(e.target.value)} placeholder="192.168.1.50" autoCapitalize="off" autoCorrect="off" spellCheck={false} inputMode="url" className="text-base" /></label>
      <div className="grid grid-cols-2 gap-2"><Button type="submit" disabled={!h.trim() || lock}><Wifi />{t('Connect')}</Button><Button type="button" variant="outline" disabled={pct !== null || lock} onClick={() => void find()}><Search />{pct === null ? t('Find it for me') : t('Searching {0}%', pct)}</Button></div>
      {pct !== null && <Progress value={pct} aria-label={t('Searching the network')} />}
      {found.length > 1 && <div className="grid gap-2"><p className="text-sm">{t('Several printers found. Choose one:')}</p>{found.map(f => <Button key={f} type="button" variant="outline" onClick={() => void use(f)}>{f}</Button>)}</div>}
      {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
    </form>
  )
}
export function ConnectBox({ open, close }: { open: boolean; close: () => void }) {
  return <Dialog open={open} onOpenChange={v => { if (!v) close() }}><DialogContent><DialogHeader><DialogTitle>{t('Connect printer')}</DialogTitle><DialogDescription>{t('The printer and this device must be on the same network.')}</DialogDescription></DialogHeader><Connection done={close} /></DialogContent></Dialog>
}

export type Theme = 'system' | 'light' | 'dark'
export function SettingsBox({ open, close, theme, setTheme, update }: { open: boolean; close: () => void; theme: Theme; setTheme: (t: Theme) => void; update: React.ReactNode }) {
  const p = usePrinter(), s = p.s, set = (d: Partial<Settings>) => act(() => printer.set(d)), [ask, setAsk] = useState(false), lock = !!p.busy
  useEffect(() => { if (!open) setAsk(false) }, [open])
  const H = ({ children }: { children: string }) => <h3 className="border-t pt-5 text-base font-semibold">{children}</h3>
  const Row = ({ k, label, hint }: { k: 'prime' | 'level'; label: string; hint: string }) => <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-medium"><span>{label}<span className="block text-xs font-normal text-muted-foreground">{hint}</span></span><Switch checked={s[k]} onCheckedChange={v => set({ [k]: v })} /></label>
  return (
    <Dialog open={open} onOpenChange={v => { if (!v) close() }}><DialogContent initialFocus={false} className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
      <DialogHeader><DialogTitle>{t('Settings')}</DialogTitle></DialogHeader>
      <Connection />
      <fieldset disabled={lock} className="grid gap-4">
        <H>{t('Foam and pen')}</H>
        <Pick label={t('Where the pen is set')} value={s.padMode} items={[{ id: 'station', name: t('Corner foam'), hint: t('Always stuck to the bed') }, { id: 'paper', name: t('Paper corner'), hint: t('A square on the paper itself') }]} onPick={padMode => set({ padMode })} />
        {s.padMode === 'station' ? <Num label={t('Corner foam thickness')} unit="mm" step={.5} value={s.padFoam} onSave={padFoam => set({ padFoam })} /> : <>
          <Pick label={t('Pen square corner')} value={s.corner} items={[{ id: 'tl', name: t('Top left') }, { id: 'tr', name: t('Top right') }, { id: 'bl', name: t('Bottom left') }, { id: 'br', name: t('Bottom right') }]} onPick={corner => set({ corner })} /><Num label={t('Pen square size')} unit="mm" value={s.square} onSave={square => set({ square })} /></>}
        <Num label={t('Foam under the paper')} hint={t('0 if the paper lies directly on the bed')} unit="mm" step={.5} value={s.foam} onSave={foam => set({ foam })} />
        <Row k="prime" label={t('Prime line before drawing')} hint={t('Wipes the blob off a ballpoint and gets it flowing')} />
        {s.padMode === 'station' && s.row > 0 && <Button variant="outline" onClick={() => act(() => printer.freshPad())}>{t('I put on fresh foam')}</Button>}
        <H>{t('Plotting')}</H>
        <Num label={t('Paper margin')} unit="mm" value={s.margin} onSave={margin => set({ margin })} />
        <Num label={t('Drawing speed')} unit="mm/s" value={s.draw} onSave={draw => set({ draw })} />
        <Num label={t('Travel speed')} unit="mm/s" value={s.travel} onSave={travel => set({ travel })} />
        <Num label={t('Acceleration')} unit="mm/s²" step={100} value={s.accel} onSave={accel => set({ accel })} />
        <Num label={t('Pen lift')} unit="mm" value={s.lift} onSave={lift => set({ lift })} />
        <H>{t('Printer')}</H>
        <Row k="level" label={t('Follow bed unevenness')} hint={s.mesh ? t('Measured {0}', day(s.mesh.when)) : t('Measure the bed while homing')} />
        {p.online && p.ready && <div className="flex min-h-11 items-center justify-between gap-3 text-sm font-medium"><span>{t('Printer draws on its own')}<span className="block text-xs font-normal text-muted-foreground">{p.solo ? t('Set up. A lost network does not stop the drawing') : t('Not set up. The app must stay connected')}</span></span>{!p.solo && <SoloSetup p={p} />}</div>}
        <Num label={t('Pen right of the nozzle')} unit="mm" value={s.dx} onSave={dx => set({ dx })} />
        <Num label={t('Pen behind the nozzle')} unit="mm" value={s.dy} onSave={dy => set({ dy })} />
        <Num label={t('Keep motors on')} unit="h" value={s.hold} onSave={hold => set({ hold })} />
        <Button variant="outline" onClick={() => act(() => printer.park())} disabled={!p.homed}>{t('Park the head')}</Button>
        <Button variant="outline" onClick={() => setAsk(true)}>{t('Restore default settings')}</Button>
      </fieldset>
      <H>{t('App')}</H>
      <Pick label={t('Language')} value={getLang()} items={LANGS} onPick={l => { localStorage.setItem('lang', l); applyLang(l) }} />
      <Pick label={t('Theme')} cols={3} value={theme} items={[{ id: 'system', name: t('Same as device') }, { id: 'light', name: t('Light') }, { id: 'dark', name: t('Dark') }]} onPick={setTheme} />
      <div className="flex flex-wrap items-center justify-between gap-3"><span className="text-sm text-muted-foreground">{t('Version {0}', VERSION)}</span>{update}</div>
      <Ask open={ask} title={t('Restore default settings?')} text={t('The saved foam position, paper and bed measurement are cleared too. Saved drawings stay.')} yes={t('Restore')} danger onClose={() => setAsk(false)} onYes={() => set({ ...DEFAULTS })} />
    </DialogContent></Dialog>
  )
}
