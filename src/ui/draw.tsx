import { useEffect, useState, type ReactNode } from 'react'
import { Check, CircleStop, Download, Frame, Home, MapPin, Minus, Pause, PenLine, Play, Plus, Video, WifiOff, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Switch } from '@/components/ui/switch'
import type { Snap } from '@/core/printer'
import { PAPERS, SPEEDS } from '@/core/settings'
import { cn } from '@/lib/utils'
import { act, getHost, printer, usePrinter } from '@/store'
import type { Planned } from '@/studio'
import { day, t } from '@/core/i18n'
import { Ask, Jog, Pick, Range, Rich, nf, time } from './bits'

export type StepId = 'home' | 'pad' | 'paper' | 'pen' | 'go'
export function steps(p: Snap): { id: StepId; name: string; ok: boolean }[] {
  return [
    { id: 'home', name: t('Home'), ok: p.homed },
    ...(p.s.padMode === 'station' ? [{ id: 'pad' as const, name: t('Corner foam'), ok: !!p.s.pad }] : []),
    { id: 'paper', name: t('Paper'), ok: !!p.s.paper }, { id: 'pen', name: t('Pen'), ok: p.pen }, { id: 'go', name: t('Plotting'), ok: false },
  ]
}
export const nextStep = (p: Snap): StepId => steps(p).find(s => !s.ok)!.id
const Steps = ({ items }: { items: ReactNode[] }) => <ol className="grid gap-2 text-sm">{items.map((x, i) => <li key={i} className="flex gap-2.5"><span className="mt-px grid size-5 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold tabular-nums">{i + 1}</span><span className="min-w-0 flex-1">{x}</span></li>)}</ol>

export function DrawPanel({ planned, planErr, step, setStep, toArt, connect, cam, setCam }: { planned: Planned | null; planErr: string; step: StepId; setStep: (s: StepId) => void; toArt: () => void; connect: () => void; cam: boolean; setCam: (v: boolean) => void }) {
  const p = usePrinter(), run = p.busy === 'Plotting', list = steps(p)
  if (!getHost()) return <Empty title={t('Printer not connected')} text={t('You connect once, after that the app remembers the address.')}><Button size="lg" onClick={connect}>{t('Connect printer')}</Button></Empty>
  if (!p.online && !run) return <Empty title={t('Cannot reach the printer')} text={t(p.neterr) || t('Connecting…')}><Button variant="outline" onClick={connect}>{t('Change address')}</Button></Empty>
  if (run && !p.job) return <Empty title={t('Getting ready to draw')} text={t('Getting the ink flowing on the foam.')} />
  if (p.job && (run || p.job.state === 'paused')) return <Running p={p} cam={cam} setCam={setCam} />
  if (p.other) return <Other p={p} />
  if (!p.ready) return <Empty title={t('The printer is stopped')} text={p.kmsg.split('\n')[0] || t('Klipper is not ready.')}><Button size="lg" onClick={() => act(() => printer.restart())}>{t('Restart')}</Button></Empty>
  return (
    <div className="grid gap-3">
      {p.job?.state === 'done' && <div className="flex items-center gap-3 rounded-xl bg-emerald-600 p-4 text-white"><Check className="size-6 shrink-0" /><p className="flex-1 font-medium">{t('Drawing finished in {0}. Put on new paper for the next one.', time(p.job.ms / 1000))}</p><Button variant="ghost" size="icon-sm" aria-label={t('Close')} onClick={() => act(() => printer.stop())}><X /></Button></div>}
      {!p.solo && <SoloCard p={p} />}
      {list.map((s, i) => (
        <section key={s.id} className={cn('rounded-xl border', step === s.id && 'border-foreground/30')}>
          <button type="button" aria-expanded={step === s.id} onClick={() => setStep(s.id)} className="flex min-h-13 w-full items-center gap-3 rounded-xl px-4 text-left font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <span className={cn('grid size-7 shrink-0 place-items-center rounded-full text-sm tabular-nums', s.ok ? 'bg-emerald-600 text-white' : step === s.id ? 'bg-primary text-primary-foreground' : 'bg-muted')}>{s.ok ? <Check className="size-4" /> : i + 1}</span>
            <span className="flex-1">{s.name}</span><span className="text-sm font-normal text-muted-foreground">{step !== s.id && brief(p, s.id, planned)}</span>
          </button>
          {step === s.id && <div className="grid gap-4 px-4 pb-4">{s.id === 'home' ? <HomeStep p={p} /> : s.id === 'pad' ? <PadStep p={p} /> : s.id === 'paper' ? <PaperStep p={p} /> : s.id === 'pen' ? <PenStep p={p} next={() => setStep('go')} /> : <GoStep p={p} planned={planned} planErr={planErr} toArt={toArt} setStep={setStep} />}</div>}
        </section>
      ))}
      <Button variant="ghost" onClick={() => setCam(!cam)}><Video />{cam ? t('Hide camera') : t('Show camera')}</Button>
    </div>
  )
}
/** Offers the add-on once; later it is in the settings. */
function SoloCard({ p }: { p: Snap }) {
  const [off, setOff] = useState(() => localStorage.getItem('solo') === 'no')
  if (off && p.busy !== 'Setting up') return null
  return <section className="grid gap-3 rounded-xl border p-4">
    <h2 className="font-semibold">{t('Let the printer draw on its own')}</h2>
    <p className="text-sm text-muted-foreground">{t('Then a drawing goes on even if you lose the network, close the app or turn off the computer. You set it up once.')}</p>
    <div className="flex flex-wrap gap-2"><SoloSetup p={p} /><Button variant="ghost" disabled={!!p.busy} onClick={() => { localStorage.setItem('solo', 'no'); setOff(true) }}>{t('Not now')}</Button></div>
  </section>
}
export function SoloSetup({ p }: { p: Snap }) {
  const [ask, setAsk] = useState(false)
  return <><Button disabled={!!p.busy || !p.ready || !!p.other} onClick={() => setAsk(true)}><Download />{p.busy === 'Setting up' ? t('Restarting the printer…') : t('Set it up')}</Button>
    <Ask open={ask} title={t('Add Plot Studio to the printer?')} yes={t('Set it up')} onClose={() => setAsk(false)} onYes={() => act(() => printer.install())}
      text={t('The app adds one small file to the printer settings and one line to printer.cfg. A copy of the old printer.cfg stays on the printer. The printer then restarts, so you will need to home it again.')} /></>
}
function brief(p: Snap, id: StepId, planned: Planned | null) {
  if (id === 'paper' && p.s.paper) return PAPERS.find(x => x.id === p.s.paperId)!.w ? p.s.land ? t('{0} landscape', PAPERS.find(x => x.id === p.s.paperId)!.name) : PAPERS.find(x => x.id === p.s.paperId)!.name : `${nf(p.s.paper[2] - p.s.paper[0], 0)} × ${nf(p.s.paper[3] - p.s.paper[1], 0)} mm`
  return id === 'go' && planned ? time(planned.plan.sec) : ''
}
function Empty({ title, text, children }: { title: string; text: string; children?: ReactNode }) { return <div className="grid justify-items-start gap-3 rounded-xl border p-5"><h2 className="text-lg font-semibold">{title}</h2><p className="text-muted-foreground">{text}</p>{children}</div> }

function HomeStep({ p }: { p: Snap }) {
  const s = p.s, [m, setM] = useState(s.level && !s.mesh), [ask, setAsk] = useState(false), under = s.foam > 0, busy = p.busy === t('Home')
  if (p.aside && !busy) return <>
    <p className="font-medium">{t('Look at the printer: is the pen hanging in the air, to the right of the bed?')}</p>
    <p className="text-sm text-muted-foreground">{t('The head will come down almost to the bed, and the pen about 6 mm below its edge. Nothing may be under the pen or the nozzle: no bed under the pen, no foam, no cable.')}</p>
    <Button size="lg" onClick={() => act(() => printer.homePenDown())}><Check />{t('It hangs free, go down')}</Button>
    <Button variant="outline" onClick={() => printer.cancelAside()}><X />{t('It does not, cancel')}</Button>
  </>
  return <>
    <p className="text-sm text-muted-foreground">{t('The printer finds its zero point. Do it once, then draw as much as you like.')}</p>
    <label className="flex min-h-11 items-center gap-3"><Switch checked={m} onCheckedChange={setM} /><span className="text-sm"><span className="font-medium">{t('Also measure the bed')}</span><span className="block text-muted-foreground">{s.mesh ? t('Last done {0}, {1} mm difference', day(s.mesh.when), nf(s.mesh.span, 2)) : t('Do it the first time, so the pen writes evenly everywhere')}</span></span></label>
    <Button size="lg" disabled={!!p.busy} onClick={() => setAsk(true)}><Home />{busy ? p.msg || t('Homing…') : t('Home without pen')}</Button>
    {!p.penHome && <><Button size="lg" variant="outline" disabled={!!p.busy || m} onClick={() => act(() => printer.homePen())}><PenLine />{t('Home with pen clamped')}</Button>
      <p className="text-sm text-muted-foreground">{m ? t('The bed can only be measured without the pen, because the head travels low over all of it.') : t('The head rises 5 cm and goes all the way right, so the pen hangs off the bed. It asks you to check before going down.')}</p></>}
    <Ask open={ask} title={t('Is the pen out?')} yes={t('Yes, start')} onClose={() => setAsk(false)} onYes={() => act(() => printer.home(m))}
      text={<>{t('Take it out or raise it at least 1 cm in the holder. The head comes down in the middle of the bed and the pen would hit it.')}{under && ' ' + t('Also remove the foam under the paper.')}{s.padMode === 'station' && (s.pad ? ' ' + t('The corner foam stays where it is.') : m ? <b className="mt-2 block text-foreground">{t('The bed must be empty now. If the foam is already in the corner, take it off. You will stick it on in the next step.')}</b> : '')}</>} />
  </>
}
function PadStep({ p }: { p: Snap }) {
  return <>
    <Steps items={[
      <Rich>{t('Stick a piece of foam, at least 3 × 3 cm, in the **right corner** of the bed. It stays there for good.')}</Rich>,
      <>{t('Lower the head and clamp the pen so its tip touches the bed.')}<Button variant="outline" className="mt-2 w-full" disabled={!!p.busy || !p.homed} onClick={() => act(() => printer.toMiddle())}><PenLine />{t('Lower head')}</Button></>,
      <>{t('Tap the foam on the map, then use the arrows to bring the tip exactly over its center.')}</>,
    ]} />
    <Jog />
    <Button size="lg" disabled={!!p.busy || !p.homed} onClick={() => act(() => printer.setPad())}><MapPin />{t('Save foam here')}</Button>
    <Button variant="ghost" disabled={!!p.busy} onClick={() => act(() => printer.set({ padMode: 'paper' }))}>{t('I have no corner foam, use a corner of the paper')}</Button>
  </>
}
function PaperStep({ p }: { p: Snap }) {
  const s = p.s, own = s.paperId === 'custom', set = (d: Parameters<typeof printer.set>[0]) => act(() => printer.set(d))
  return <>
    <Pick label={t('Paper size')} value={s.paperId} items={PAPERS} onPick={paperId => set({ paperId })} />
    {!own && <Pick label={t('Paper orientation')} value={s.land ? 'l' : 'p'} items={[{ id: 'p', name: t('Upright') }, { id: 'l', name: t('Landscape') }]} onPick={v => set({ land: v === 'l' })} />}
    <p className="text-sm text-muted-foreground"><Rich>{own ? t('Tape the paper down. Bring the pen tip over its **bottom left corner**, save it, then do the same for the **top right** one. Tap the map or use the arrows.') : t('Tape the paper down. Bring the pen tip over its **bottom left corner**. Tap the map or use the arrows.')}</Rich></p>
    <Jog />
    <div className={cn('grid gap-2', own && 'grid-cols-2')}>
      <Button size="lg" disabled={!!p.busy || !p.homed} onClick={() => act(() => printer.corner('a'))}><MapPin />{own ? t('Bottom left') : t('Save paper corner')}</Button>
      {own && <Button size="lg" disabled={!!p.busy || !p.homed} onClick={() => act(() => printer.corner('b'))}><MapPin />{t('Top right')}</Button>}
    </div>
  </>
}
function PenStep({ p, next }: { p: Snap; next: () => void }) {
  const foam = p.s.padMode === 'station'
  return <>
    <Steps items={[
      <>{foam ? t('Bring the head to the foam.') : t('Bring the head to the pen square.')}<Button variant="outline" className="mt-2 w-full" disabled={!!p.busy || !p.homed} onClick={() => act(() => printer.toPad())}><MapPin />{foam ? t('Go to foam') : t('Go to square')}</Button></>,
      <>{t('Loosen the pen, let it down until the tip just touches, then clamp it.')}<Button className="mt-2 w-full" disabled={!!p.busy || !p.atPad} onClick={() => act(() => printer.penSet())}><Check />{t('It is clamped')}</Button></>,
      <>{t('Try a test line. If it does not write, add pressure.')}<Button variant="outline" className="mt-2 w-full" disabled={!!p.busy || !p.pen} onClick={() => act(() => printer.test())}><PenLine />{t('Test')}</Button></>,
    ]} />
    <Press p={p} />
    {p.pen && <Button size="lg" disabled={!!p.busy} onClick={next}>{t('It writes well, continue')}</Button>}
  </>
}
function Press({ p }: { p: Snap }) {
  const v = p.s.press, go = (d: number) => act(() => printer.setPress(v + d))
  return <div className="flex items-center gap-2"><span className="flex-1 text-sm font-medium">{t('Pen pressure')}</span><Button variant="outline" size="icon" aria-label={t('Less pressure')} onClick={() => go(-.1)}><Minus /></Button><output className="w-16 text-center tabular-nums">{nf(v)} mm</output><Button variant="outline" size="icon" aria-label={t('More pressure')} onClick={() => go(.1)}><Plus /></Button></div>
}
function GoStep({ p, planned, planErr, toArt, setStep }: { p: Snap; planned: Planned | null; planErr: string; toArt: () => void; setStep: (s: StepId) => void }) {
  const need = nextStep(p), miss = steps(p).find(s => s.id === need)!, pl = planned?.plan
  return <>
    {pl ? <p className="text-sm text-muted-foreground"><b className="text-2xl font-semibold tabular-nums text-foreground">{time(pl.sec)}</b><br />{t('{0} m of lines, {1} strokes', nf(pl.ink / 1000), pl.lines.length)}</p> : <p className="text-sm">{planErr || t('No drawing yet.')} <Button variant="link" className="px-1" onClick={toArt}>{t('Open drawing')}</Button></p>}
    <Pick label={t('Speed')} value={p.s.speed} items={SPEEDS} onPick={speed => act(() => printer.set({ speed }))} />
    {p.s.speed === 'custom' && <p className="text-sm text-muted-foreground">{t('You are using your own speed from the settings: {0} mm/s.', p.s.draw)}</p>}
    <Press p={p} />
    <Button variant="outline" disabled={!!p.busy || !p.homed || !p.s.paper} onClick={() => act(() => printer.frame(pl ?? null))}><Frame />{t('Trace the frame without drawing')}</Button>
    {need === 'go' ? <Button size="lg" disabled={!!p.busy || !pl} onClick={() => act(() => printer.draw(pl!))}><Play />{t('Start drawing')}</Button> : <Button size="lg" onClick={() => setStep(need)}>{t('First: {0}', miss.name)}</Button>}
  </>
}

function Running({ p, cam, setCam }: { p: Snap; cam: boolean; setCam: (v: boolean) => void }) {
  const j = p.job!, paused = p.busy !== 'Plotting', [stop, setStop] = useState(false), left = j.plan.sec * (1 - j.pct / 100) * 100 / (paused ? 100 : p.pace)
  return (
    <div className="grid gap-5">
      <div className="grid gap-2 rounded-xl border p-5">
        <div className="flex items-baseline justify-between gap-3"><span className="text-4xl font-semibold tabular-nums">{j.pct} %</span><span className="text-right text-sm text-muted-foreground">{paused ? t('Paused, the pen is up') : j.sent !== null ? t('Sending to the printer {0}%', j.sent) : p.want ? t('Finishing the stroke…') : t('{0} left', time(left))}</span></div>
        <Progress value={j.pct} aria-label={t('Drawn')} />
        {!paused && j.solo && j.sent === null && <p className={cn('flex items-center gap-2 text-sm', !j.off && 'text-muted-foreground')}>{j.off && <WifiOff className="size-4 shrink-0" />}{j.off ? t('No connection. The printer keeps drawing on its own.') : t('The printer draws on its own, you can close the app.')}</p>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {paused ? <Button size="lg" onClick={() => act(() => printer.resume())}><Play />{t('Resume')}</Button> : <Button size="lg" disabled={!!p.want} onClick={() => act(() => printer.pause())}><Pause />{t('Pause')}</Button>}
        <Button size="lg" variant="destructive" onClick={() => setStop(true)}><CircleStop />{t('Stop drawing')}</Button>
      </div>
      {!paused && <Range label={t('Pace')} value={p.pace} min={25} max={200} step={5} show={v => v + ' %'} onDone={v => act(() => printer.setPace(v))} />}
      <Press p={p} />
      <Button variant="outline" onClick={() => setCam(!cam)}><Video />{cam ? t('Hide camera') : t('Show camera')}</Button>
      <Ask open={stop} title={t('Stop drawing?')} text={t('The pen goes up and this drawing cannot be resumed.')} yes={t('Stop drawing')} danger onClose={() => setStop(false)} onYes={() => act(() => printer.stop())} />
    </div>
  )
}
function Other({ p }: { p: Snap }) {
  const o = p.other!, draw = !!o.n
  return <Empty title={draw ? t('Another device is drawing') : t('Another device is using the printer')} text={draw ? t('{0}% drawn.', Math.round(100 * (o.i ?? 0) / o.n!)) : t(o.name)}>{draw && <><Progress className="w-full" value={100 * (o.i ?? 0) / o.n!} aria-label={t('Drawn')} /><Button size="lg" onClick={() => act(() => printer.pause())}><Pause />{t('Pause it')}</Button></>}</Empty>
}

export function Cam() {
  const [n, set] = useState(0), [bad, setBad] = useState(false), host = getHost().replace(/^https?:\/\//, '').replace(/:7125$/, '')
  useEffect(() => { const t = setInterval(() => set(v => v + 1), 1000); return () => clearInterval(t) }, [])
  return <div className="flex size-full items-center justify-center p-3">{bad ? <p className="text-muted-foreground">{t('The camera is not available.')}</p> : <img alt={t('Camera image')} className="max-h-full max-w-full rounded-lg object-contain" src={`http://${host}/webcam/?action=snapshot&t=${n}`} onError={() => setBad(true)} />}</div>
}
