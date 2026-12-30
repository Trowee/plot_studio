import { useEffect, useState, type ReactNode } from 'react'
import { Check, CircleStop, Frame, Home, MapPin, Minus, Pause, PenLine, Play, Plus, Video, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Switch } from '@/components/ui/switch'
import type { Snap } from '@/core/printer'
import { PAPERS, SPEEDS } from '@/core/settings'
import { cn } from '@/lib/utils'
import { act, getHost, printer, usePrinter } from '@/store'
import type { Planned } from '@/studio'
import { Ask, Jog, Pick, Range, nf, time } from './bits'

export type StepId = 'home' | 'pad' | 'paper' | 'pen' | 'go'
export function steps(p: Snap): { id: StepId; name: string; ok: boolean }[] {
  return [
    { id: 'home', name: 'Home', ok: p.homed },
    ...(p.s.padMode === 'station' ? [{ id: 'pad' as const, name: 'Pena u uglu', ok: !!p.s.pad }] : []),
    { id: 'paper', name: 'Papir', ok: !!p.s.paper }, { id: 'pen', name: 'Olovka', ok: p.pen }, { id: 'go', name: 'Crtanje', ok: false },
  ]
}
export const nextStep = (p: Snap): StepId => steps(p).find(s => !s.ok)!.id
const Steps = ({ items }: { items: ReactNode[] }) => <ol className="grid gap-2 text-sm">{items.map((x, i) => <li key={i} className="flex gap-2.5"><span className="mt-px grid size-5 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold tabular-nums">{i + 1}</span><span className="min-w-0 flex-1">{x}</span></li>)}</ol>

export function DrawPanel({ planned, planErr, step, setStep, toArt, connect, cam, setCam }: { planned: Planned | null; planErr: string; step: StepId; setStep: (s: StepId) => void; toArt: () => void; connect: () => void; cam: boolean; setCam: (v: boolean) => void }) {
  const p = usePrinter(), run = p.busy === 'Crtanje', list = steps(p)
  if (!getHost()) return <Empty title="Štampač nije povezan" text="Povezuje se jednom, posle toga aplikacija sama pamti adresu."><Button size="lg" onClick={connect}>Poveži štampač</Button></Empty>
  if (!p.online && !run) return <Empty title="Nema veze sa štampačem" text={p.neterr || 'Povezujem se…'}><Button variant="outline" onClick={connect}>Promeni adresu</Button></Empty>
  if (run && !p.job) return <Empty title="Spremam crtanje" text="Olovka se razmazuje na peni." />
  if (p.job && (run || p.job.state === 'paused')) return <Running p={p} cam={cam} setCam={setCam} />
  if (p.other) return <Other p={p} />
  if (!p.ready) return <Empty title="Štampač je zaustavljen" text={p.kmsg.split('\n')[0] || 'Klipper nije spreman.'}><Button size="lg" onClick={() => act(() => printer.restart())}>Restartuj</Button></Empty>
  return (
    <div className="grid gap-3">
      {p.job?.state === 'done' && <div className="flex items-center gap-3 rounded-xl bg-emerald-600 p-4 text-white"><Check className="size-6 shrink-0" /><p className="flex-1 font-medium">Crtež je gotov za {time(p.job.ms / 1000)}. Stavi nov papir za sledeći.</p><Button variant="ghost" size="icon-sm" aria-label="Zatvori" onClick={() => act(() => printer.stop())}><X /></Button></div>}
      {list.map((s, i) => (
        <section key={s.id} className={cn('rounded-xl border', step === s.id && 'border-foreground/30')}>
          <button type="button" aria-expanded={step === s.id} onClick={() => setStep(s.id)} className="flex min-h-13 w-full items-center gap-3 rounded-xl px-4 text-left font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <span className={cn('grid size-7 shrink-0 place-items-center rounded-full text-sm tabular-nums', s.ok ? 'bg-emerald-600 text-white' : step === s.id ? 'bg-primary text-primary-foreground' : 'bg-muted')}>{s.ok ? <Check className="size-4" /> : i + 1}</span>
            <span className="flex-1">{s.name}</span><span className="text-sm font-normal text-muted-foreground">{step !== s.id && brief(p, s.id, planned)}</span>
          </button>
          {step === s.id && <div className="grid gap-4 px-4 pb-4">{s.id === 'home' ? <HomeStep p={p} /> : s.id === 'pad' ? <PadStep p={p} /> : s.id === 'paper' ? <PaperStep p={p} /> : s.id === 'pen' ? <PenStep p={p} next={() => setStep('go')} /> : <GoStep p={p} planned={planned} planErr={planErr} toArt={toArt} setStep={setStep} />}</div>}
        </section>
      ))}
      <Button variant="ghost" onClick={() => setCam(!cam)}><Video />{cam ? 'Sakrij kameru' : 'Prikaži kameru'}</Button>
    </div>
  )
}
function brief(p: Snap, id: StepId, planned: Planned | null) {
  if (id === 'paper' && p.s.paper) return PAPERS.find(x => x.id === p.s.paperId)!.w ? PAPERS.find(x => x.id === p.s.paperId)!.name + (p.s.land ? ' položeno' : '') : `${nf(p.s.paper[2] - p.s.paper[0], 0)} × ${nf(p.s.paper[3] - p.s.paper[1], 0)} mm`
  return id === 'go' && planned ? time(planned.plan.sec) : ''
}
function Empty({ title, text, children }: { title: string; text: string; children?: ReactNode }) { return <div className="grid justify-items-start gap-3 rounded-xl border p-5"><h2 className="text-lg font-semibold">{title}</h2><p className="text-muted-foreground">{text}</p>{children}</div> }

function HomeStep({ p }: { p: Snap }) {
  const s = p.s, [m, setM] = useState(s.level && !s.mesh), [ask, setAsk] = useState(false), under = s.foam > 0, busy = p.busy === 'Home'
  if (p.aside && !busy) return <>
    <p className="font-medium">Pogledaj štampač: da li olovka visi u prazno, desno od stola?</p>
    <p className="text-sm text-muted-foreground">Glava će se spustiti skoro do stola, a olovka i oko 6 mm ispod njegove ivice. Ispod olovke i ispod dizne ne sme biti ničega: ni stola, ni pene, ni kabla.</p>
    <Button size="lg" onClick={() => act(() => printer.homePenDown())}><Check />Visi u prazno, spusti</Button>
    <Button variant="outline" onClick={() => printer.cancelAside()}><X />Ne visi, odustani</Button>
  </>
  return <>
    <p className="text-sm text-muted-foreground">Štampač nađe svoj početak. Jednom na početku, pa crtaš koliko hoćeš.</p>
    <label className="flex min-h-11 items-center gap-3"><Switch checked={m} onCheckedChange={setM} /><span className="text-sm"><span className="font-medium">Izmeri i neravnine stola</span><span className="block text-muted-foreground">{s.mesh ? `Poslednji put ${s.mesh.when}, razlika ${nf(s.mesh.span, 2)} mm` : 'Uradi prvi put, da olovka svuda jednako piše'}</span></span></label>
    <Button size="lg" disabled={!!p.busy} onClick={() => setAsk(true)}><Home />{busy ? p.msg || 'Radim Home…' : 'Home bez olovke'}</Button>
    {!p.penHome && <><Button size="lg" variant="outline" disabled={!!p.busy || m} onClick={() => act(() => printer.homePen())}><PenLine />Home sa stegnutom olovkom</Button>
      <p className="text-sm text-muted-foreground">{m ? 'Neravnine se mere samo bez olovke, jer glava tada ide nisko preko celog stola.' : 'Glava se digne 5 cm i ode skroz desno, da olovka visi van stola. Pre spuštanja te pita da proveriš.'}</p></>}
    <Ask open={ask} title="Je l' olovka izvađena?" yes="Jeste, kreni" onClose={() => setAsk(false)} onYes={() => act(() => printer.home(m))}
      text={<>Izvadi je ili je podigni bar 1 cm u držaču. Glava se spušta nasred stola i olovka bi udarila.{under && ' Skloni i penu ispod papira.'}{s.padMode === 'station' && (s.pad ? ' Pena u uglu ostaje gde jeste.' : m ? <b className="mt-2 block text-foreground">Sto sada mora biti prazan. Ako si već zalepio penu u ugao, skini je. Zalepićeš je u sledećem koraku.</b> : '')}</>} />
  </>
}
function PadStep({ p }: { p: Snap }) {
  return <>
    <Steps items={[
      <>Zalepi parče pene, bar 3 × 3 cm, u <b>desni ugao</b> stola. Tu ostaje stalno.</>,
      <>Spusti glavu i stegni olovku tako da vrh dodirne sto.<Button variant="outline" className="mt-2 w-full" disabled={!!p.busy || !p.homed} onClick={() => act(() => printer.toMiddle())}><PenLine />Spusti glavu</Button></>,
      <>Na mapi dodirni gde je pena, pa strelicama dovedi vrh tačno iznad njene sredine.</>,
    ]} />
    <Jog />
    <Button size="lg" disabled={!!p.busy || !p.homed} onClick={() => act(() => printer.setPad())}><MapPin />Zapamti penu ovde</Button>
    <Button variant="ghost" disabled={!!p.busy} onClick={() => act(() => printer.set({ padMode: 'paper' }))}>Nemam penu u uglu, koristi ugao papira</Button>
  </>
}
function PaperStep({ p }: { p: Snap }) {
  const s = p.s, own = s.paperId === 'svoj', set = (d: Parameters<typeof printer.set>[0]) => act(() => printer.set(d))
  return <>
    <Pick label="Veličina papira" value={s.paperId} items={PAPERS} onPick={paperId => set({ paperId })} />
    {!own && <Pick label="Položaj papira" value={s.land ? 'l' : 'p'} items={[{ id: 'p', name: 'Uspravno' }, { id: 'l', name: 'Položeno' }]} onPick={v => set({ land: v === 'l' })} />}
    <p className="text-sm text-muted-foreground">Zalepi papir. Dovedi vrh olovke iznad njegovog <b className="text-foreground">donjeg levog ugla</b>{own && <>, zapamti, pa isto za <b className="text-foreground">gornji desni</b></>}. Dodirni mapu ili koristi strelice.</p>
    <Jog />
    <div className={cn('grid gap-2', own && 'grid-cols-2')}>
      <Button size="lg" disabled={!!p.busy || !p.homed} onClick={() => act(() => printer.corner('a'))}><MapPin />{own ? 'Donji levi' : 'Zapamti ugao papira'}</Button>
      {own && <Button size="lg" disabled={!!p.busy || !p.homed} onClick={() => act(() => printer.corner('b'))}><MapPin />Gornji desni</Button>}
    </div>
  </>
}
function PenStep({ p, next }: { p: Snap; next: () => void }) {
  const at = p.s.padMode === 'station' ? 'penu' : 'kvadratić'
  return <>
    <Steps items={[
      <>Dovedi glavu na {at}.<Button variant="outline" className="mt-2 w-full" disabled={!!p.busy || !p.homed} onClick={() => act(() => printer.toPad())}><MapPin />Idi na {at}</Button></>,
      <>Popusti olovku, spusti je dok vrh tek dodirne, pa stegni.<Button className="mt-2 w-full" disabled={!!p.busy || !p.atPad} onClick={() => act(() => printer.penSet())}><Check />Stegnuta je</Button></>,
      <>Probaj crticu. Ako ne piše, dodaj pritisak.<Button variant="outline" className="mt-2 w-full" disabled={!!p.busy || !p.pen} onClick={() => act(() => printer.test())}><PenLine />Proba</Button></>,
    ]} />
    <Press p={p} />
    {p.pen && <Button size="lg" disabled={!!p.busy} onClick={next}>Piše lepo, dalje</Button>}
  </>
}
function Press({ p }: { p: Snap }) {
  const v = p.s.press, go = (d: number) => act(() => printer.setPress(v + d))
  return <div className="flex items-center gap-2"><span className="flex-1 text-sm font-medium">Pritisak olovke</span><Button variant="outline" size="icon" aria-label="Manji pritisak" onClick={() => go(-.1)}><Minus /></Button><output className="w-16 text-center tabular-nums">{nf(v)} mm</output><Button variant="outline" size="icon" aria-label="Veći pritisak" onClick={() => go(.1)}><Plus /></Button></div>
}
function GoStep({ p, planned, planErr, toArt, setStep }: { p: Snap; planned: Planned | null; planErr: string; toArt: () => void; setStep: (s: StepId) => void }) {
  const need = nextStep(p), miss = steps(p).find(s => s.id === need)!, pl = planned?.plan
  return <>
    {pl ? <p className="text-sm text-muted-foreground"><b className="text-2xl font-semibold tabular-nums text-foreground">{time(pl.sec)}</b><br />{nf(pl.ink / 1000)} m linija, {pl.lines.length} poteza</p> : <p className="text-sm">{planErr || 'Još nema crteža.'} <Button variant="link" className="px-1" onClick={toArt}>Otvori crtež</Button></p>}
    <Pick label="Brzina" value={p.s.speed} items={SPEEDS} onPick={speed => act(() => printer.set({ speed }))} />
    {p.s.speed === 'svoje' && <p className="text-sm text-muted-foreground">Koristiš svoju brzinu iz podešavanja: {p.s.draw} mm/s.</p>}
    <Press p={p} />
    <Button variant="outline" disabled={!!p.busy || !p.homed || !p.s.paper} onClick={() => act(() => printer.frame(pl ?? null))}><Frame />Pokaži okvir bez crtanja</Button>
    {need === 'go' ? <Button size="lg" disabled={!!p.busy || !pl} onClick={() => act(() => printer.draw(pl!))}><Play />Crtaj</Button> : <Button size="lg" onClick={() => setStep(need)}>Prvo: {miss.name}</Button>}
  </>
}

function Running({ p, cam, setCam }: { p: Snap; cam: boolean; setCam: (v: boolean) => void }) {
  const j = p.job!, paused = p.busy !== 'Crtanje', [stop, setStop] = useState(false), left = j.plan.sec * (1 - j.pct / 100) * 100 / (paused ? 100 : p.pace)
  return (
    <div className="grid gap-5">
      <div className="grid gap-2 rounded-xl border p-5">
        <div className="flex items-baseline justify-between gap-3"><span className="text-4xl font-semibold tabular-nums">{j.pct} %</span><span className="text-right text-sm text-muted-foreground">{paused ? 'Pauza, olovka je gore' : p.want ? 'Završavam potez…' : `Još oko ${time(left)}`}</span></div>
        <Progress value={j.pct} aria-label="Nacrtano" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        {paused ? <Button size="lg" onClick={() => act(() => printer.resume())}><Play />Nastavi</Button> : <Button size="lg" disabled={!!p.want} onClick={() => act(() => printer.pause())}><Pause />Pauza</Button>}
        <Button size="lg" variant="destructive" onClick={() => setStop(true)}><CircleStop />Prekini</Button>
      </div>
      {!paused && <Range label="Tempo" value={p.pace} min={25} max={200} step={5} show={v => v + ' %'} onDone={v => act(() => printer.setPace(v))} />}
      <Press p={p} />
      <Button variant="outline" onClick={() => setCam(!cam)}><Video />{cam ? 'Sakrij kameru' : 'Prikaži kameru'}</Button>
      <Ask open={stop} title="Prekinuti crtanje?" text="Olovka se podiže, a ovaj crtež ne može da se nastavi." yes="Prekini" danger onClose={() => setStop(false)} onYes={() => act(() => printer.stop())} />
    </div>
  )
}
function Other({ p }: { p: Snap }) {
  const o = p.other!, draw = o.name === 'Crtanje' && !!o.n
  return <Empty title={draw ? 'Crta drugi uređaj' : 'Štampač koristi drugi uređaj'} text={draw ? `Nacrtano ${Math.round(100 * (o.i ?? 0) / o.n!)} %.` : o.name}>{draw && <><Progress className="w-full" value={100 * (o.i ?? 0) / o.n!} aria-label="Nacrtano" /><Button size="lg" onClick={() => act(() => printer.pause())}><Pause />Pauziraj</Button></>}</Empty>
}

export function Cam() {
  const [n, set] = useState(0), [bad, setBad] = useState(false), host = getHost().replace(/^https?:\/\//, '').replace(/:7125$/, '')
  useEffect(() => { const t = setInterval(() => set(v => v + 1), 1000); return () => clearInterval(t) }, [])
  return <div className="flex size-full items-center justify-center p-3">{bad ? <p className="text-muted-foreground">Kamera nije dostupna.</p> : <img alt="Slika sa kamere" className="max-h-full max-w-full rounded-lg object-contain" src={`http://${host}/webcam/?action=snapshot&t=${n}`} onError={() => setBad(true)} />}</div>
}
