import { useEffect, useRef, useState } from 'react'
import { Search, Wifi } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { Switch } from '@/components/ui/switch'
import { baseUrl, makeNet } from '@/core/net'
import { DEFAULTS, type Settings } from '@/core/settings'
import { VERSION, http, scan } from '@/platform'
import { act, getHost, printer, setHost, usePrinter } from '@/store'
import { Ask, Num, Pick } from './bits'

export function Connection({ done }: { done?: () => void }) {
  const p = usePrinter(), [h, set] = useState(getHost()), [pct, setPct] = useState<number | null>(null), [found, setFound] = useState<string[]>([]), [err, setErr] = useState(''), busy = useRef(false)
  const use = async (host: string) => {
    if (busy.current) return; busy.current = true; setErr('')
    try {
      let a = host.trim(); baseUrl(a)
      try { await makeNet(a, http).get('/server/info', 5000) } catch (e) { if (/:\d+$/.test(a)) throw e; await makeNet(a + ':7125', http).get('/server/info', 5000).catch(() => { throw e }); a += ':7125' }
      set(a); setHost(a); toast.success('Štampač je povezan'); done?.()
    } catch (e) { setErr((e as Error).message) } finally { busy.current = false }
  }
  const find = async () => {
    setErr(''); setFound([]); setPct(0)
    try { const l = await scan(getHost(), (d, a) => setPct(Math.round(100 * d / a))); setFound(l); if (l.length === 1) await use(l[0]); else if (!l.length) setErr('Nisam našao štampač. Proveri da je upaljen i na istoj mreži') } catch (e) { setErr((e as Error).message) } finally { setPct(null) }
  }
  const lock = p.busy === 'Crtanje'
  return (
    <form className="grid gap-3" onSubmit={e => { e.preventDefault(); void use(h) }}>
      <label className="grid gap-1.5 text-sm font-medium">Adresa štampača<Input value={h} disabled={lock} onChange={e => set(e.target.value)} placeholder="192.168.1.50" autoCapitalize="off" autoCorrect="off" spellCheck={false} inputMode="url" className="text-base" /></label>
      <div className="grid grid-cols-2 gap-2"><Button type="submit" disabled={!h.trim() || lock}><Wifi />Poveži</Button><Button type="button" variant="outline" disabled={pct !== null || lock} onClick={() => void find()}><Search />{pct === null ? 'Nađi sam' : `Tražim ${pct} %`}</Button></div>
      {pct !== null && <Progress value={pct} aria-label="Pretraga mreže" />}
      {found.length > 1 && <div className="grid gap-2"><p className="text-sm">Našao sam više štampača. Izaberi:</p>{found.map(f => <Button key={f} type="button" variant="outline" onClick={() => void use(f)}>{f}</Button>)}</div>}
      {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
    </form>
  )
}
export function ConnectBox({ open, close }: { open: boolean; close: () => void }) {
  return <Dialog open={open} onOpenChange={v => { if (!v) close() }}><DialogContent><DialogHeader><DialogTitle>Poveži štampač</DialogTitle><DialogDescription>Štampač i ovaj uređaj moraju biti na istoj mreži.</DialogDescription></DialogHeader><Connection done={close} /></DialogContent></Dialog>
}

export type Theme = 'system' | 'light' | 'dark'
export function SettingsBox({ open, close, theme, setTheme, update }: { open: boolean; close: () => void; theme: Theme; setTheme: (t: Theme) => void; update: React.ReactNode }) {
  const p = usePrinter(), s = p.s, set = (d: Partial<Settings>) => act(() => printer.set(d)), [ask, setAsk] = useState(false), lock = !!p.busy
  useEffect(() => { if (!open) setAsk(false) }, [open])
  const H = ({ children }: { children: string }) => <h3 className="border-t pt-5 text-base font-semibold">{children}</h3>
  const Row = ({ k, label, hint }: { k: 'prime' | 'level'; label: string; hint: string }) => <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-medium"><span>{label}<span className="block text-xs font-normal text-muted-foreground">{hint}</span></span><Switch checked={s[k]} onCheckedChange={v => set({ [k]: v })} /></label>
  return (
    <Dialog open={open} onOpenChange={v => { if (!v) close() }}><DialogContent initialFocus={false} className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
      <DialogHeader><DialogTitle>Podešavanja</DialogTitle></DialogHeader>
      <Connection />
      <fieldset disabled={lock} className="grid gap-4">
        <H>Pena i olovka</H>
        <Pick label="Gde se namešta olovka" value={s.padMode} items={[{ id: 'station', name: 'Pena u uglu', hint: 'Stalno zalepljena na stolu' }, { id: 'paper', name: 'Ugao papira', hint: 'Kvadratić na samom papiru' }]} onPick={padMode => set({ padMode })} />
        {s.padMode === 'station' ? <Num label="Debljina pene u uglu" unit="mm" step={.5} value={s.padFoam} onSave={padFoam => set({ padFoam })} /> : <>
          <Pick label="Ugao kvadratića" value={s.corner} items={[{ id: 'gl', name: 'Gore levo' }, { id: 'gd', name: 'Gore desno' }, { id: 'dl', name: 'Dole levo' }, { id: 'dd', name: 'Dole desno' }]} onPick={corner => set({ corner })} /><Num label="Veličina kvadratića" unit="mm" value={s.square} onSave={square => set({ square })} /></>}
        <Num label="Pena ispod papira" hint="0 ako je papir direktno na stolu" unit="mm" step={.5} value={s.foam} onSave={foam => set({ foam })} />
        <Row k="prime" label="Crtica pre crtanja" hint="Skine kap sa hemijske i razmaže je" />
        {s.padMode === 'station' && s.row > 0 && <Button variant="outline" onClick={() => act(() => printer.freshPad())}>Stavio sam čistu penu</Button>}
        <H>Crtanje</H>
        <Num label="Margina papira" unit="mm" value={s.margin} onSave={margin => set({ margin })} />
        <Num label="Brzina crtanja" unit="mm/s" value={s.draw} onSave={draw => set({ draw })} />
        <Num label="Brzina bez crtanja" unit="mm/s" value={s.travel} onSave={travel => set({ travel })} />
        <Num label="Ubrzanje" unit="mm/s²" step={100} value={s.accel} onSave={accel => set({ accel })} />
        <Num label="Podizanje olovke" unit="mm" value={s.lift} onSave={lift => set({ lift })} />
        <H>Štampač</H>
        <Row k="level" label="Prati neravnine stola" hint={s.mesh ? `Izmereno ${s.mesh.when}` : 'Izmeri sto uz Home'} />
        <Num label="Olovka desno od dizne" unit="mm" value={s.dx} onSave={dx => set({ dx })} />
        <Num label="Olovka iza dizne" unit="mm" value={s.dy} onSave={dy => set({ dy })} />
        <Num label="Drži Home upaljen" unit="h" value={s.hold} onSave={hold => set({ hold })} />
        <Button variant="outline" onClick={() => act(() => printer.park())} disabled={!p.homed}>Skloni glavu u stranu</Button>
        <Button variant="outline" onClick={() => setAsk(true)}>Vrati početna podešavanja</Button>
      </fieldset>
      <H>Aplikacija</H>
      <Pick label="Izgled" cols={3} value={theme} items={[{ id: 'system', name: 'Kao uređaj' }, { id: 'light', name: 'Svetlo' }, { id: 'dark', name: 'Tamno' }]} onPick={setTheme} />
      <div className="flex flex-wrap items-center justify-between gap-3"><span className="text-sm text-muted-foreground">Verzija {VERSION}</span>{update}</div>
      <Ask open={ask} title="Vratiti početna podešavanja?" text="Brišu se i zapamćeno mesto pene, papir i merenje stola. Sačuvani crteži ostaju." yes="Vrati" danger onClose={() => setAsk(false)} onYes={() => set({ ...DEFAULTS })} />
    </DialogContent></Dialog>
  )
}
