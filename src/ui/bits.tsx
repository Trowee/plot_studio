import { t } from '@/core/i18n'
import { useEffect, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUp, ArrowUpFromLine, ChevronDown } from 'lucide-react'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Slider } from '@/components/ui/slider'
import { padOnBed } from '@/core/printer'
import { cn } from '@/lib/utils'
import { act, printer, usePrinter } from '@/store'

export { num as nf } from '@/core/i18n'
export const time = (s: number) => { const m = Math.round(s / 60); return s < 60 ? t('under a minute') : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min` }

export function Range({ label, value, min, max, step = 1, show, onChange, onDone }: { label: string; value: number; min: number; max: number; step?: number; show?: (v: number) => string; onChange?: (v: number) => void; onDone?: (v: number) => void }) {
  const [v, set] = useState(value); useEffect(() => set(value), [value])
  const one = (x: number | readonly number[]) => Array.isArray(x) ? x[0] as number : x as number
  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-3">
      <span className="text-sm font-medium">{label}</span><output className="text-sm tabular-nums text-muted-foreground">{show ? show(v) : v}</output>
      <Slider className="col-span-2" aria-label={label} value={[v]} min={min} max={max} step={step} onValueChange={x => { set(one(x)); onChange?.(one(x)) }} onValueCommitted={x => onDone?.(one(x))} />
    </div>
  )
}
export function Num({ label, unit, value, step = 1, onSave, hint }: { label: string; unit?: string; value: number; step?: number; hint?: string; onSave: (v: number) => void }) {
  const [t, set] = useState(String(value)); useEffect(() => set(String(value)), [value])
  const go = () => { const v = parseFloat(t.replace(',', '.')); if (Number.isFinite(v) && v !== value) onSave(v); else set(String(value)) }
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="min-w-0 text-sm font-medium">{label}{hint && <span className="block text-xs font-normal text-muted-foreground">{hint}</span>}</span>
      <span className="flex shrink-0 items-center gap-2"><Input className="w-20 text-right tabular-nums" inputMode="decimal" value={t} step={step} onChange={e => set(e.target.value)} onBlur={go} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} /><span className="w-9 text-xs text-muted-foreground">{unit}</span></span>
    </label>
  )
}
export function Pick<T extends string>({ value, items, onPick, cols = 2, label }: { value: T; items: { id: T; name: string; hint?: string }[]; onPick: (v: T) => void; cols?: 2 | 3 | 4; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('grid gap-2', cols === 2 ? 'grid-cols-2' : cols === 3 ? 'grid-cols-3' : 'grid-cols-4')}>
      {items.map(i => (
        <button key={i.id} type="button" role="radio" aria-checked={value === i.id} onClick={() => onPick(i.id)}
          className={cn('min-h-11 rounded-lg border px-3 py-2 text-left text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50', !i.hint && 'text-center', value === i.id ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-muted')}>
          {t(i.name)}{i.hint && <span className={cn('block text-xs leading-snug font-normal', value === i.id ? 'opacity-80' : 'text-muted-foreground')}>{t(i.hint)}</span>}
        </button>
      ))}
    </div>
  )
}
/** A sentence where **this** is bold. */
export const Rich = ({ children }: { children: string }) => <>{children.split('**').map((x, i) => i % 2 ? <b key={i} className="text-foreground">{x}</b> : x)}</>
/** Rarely used settings, folded until needed. */
export function More({ label, children }: { label: string; children: ReactNode }) {
  const [on, set] = useState(false)
  return <><Button variant="outline" aria-expanded={on} onClick={() => set(!on)}>{label}<ChevronDown className={cn('transition-transform', on && 'rotate-180')} /></Button>{on && <div className="grid gap-3">{children}</div>}</>
}
export function Ask({ open, title, text, yes, danger, onYes, onClose }: { open: boolean; title: string; text: ReactNode; yes: string; danger?: boolean; onYes: () => void; onClose: () => void }) {
  return (
    <AlertDialog open={open} onOpenChange={o => { if (!o) onClose() }}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{title}</AlertDialogTitle><AlertDialogDescription>{text}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>{t('Cancel')}</AlertDialogCancel><AlertDialogAction variant={danger ? 'destructive' : 'default'} onClick={() => { onClose(); onYes() }}>{yes}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

const STEP = [1, 10, 50]
export function Jog() {
  const p = usePrinter(), [d, set] = useState(10), off = !!p.busy || !p.homed, go = (x: number, y: number) => act(() => printer.jog(x * d, y * d))
  const B = ({ x, y, at, name, children }: { x: number; y: number; at: string; name: string; children: ReactNode }) => <Button variant="outline" size="icon" className={cn('size-13', at)} disabled={off} aria-label={name} onClick={() => go(x, y)}>{children}</Button>
  return (
    <div className="grid gap-3">
    <div className="flex items-center justify-center gap-6">
      <div className="grid grid-cols-3 gap-1.5">
        <B x={0} y={1} at="col-start-2" name={t('Back')}><ArrowUp /></B><B x={-1} y={0} at="col-start-1 row-start-2" name={t('Left')}><ArrowLeft /></B>
        <span className="col-start-2 row-start-2 grid size-13 place-items-center text-xs tabular-nums text-muted-foreground">{d} mm</span>
        <B x={1} y={0} at="col-start-3 row-start-2" name={t('Right')}><ArrowRight /></B><B x={0} y={-1} at="col-start-2 row-start-3" name={t('Front')}><ArrowDown /></B>
      </div>
      <div role="radiogroup" aria-label={t('Step')} className="grid gap-1.5">{STEP.map(v => <Button key={v} role="radio" aria-checked={d === v} variant={d === v ? 'default' : 'outline'} className="tabular-nums" onClick={() => set(v)}>{v} mm</Button>)}</div>
    </div>
    <div className="grid grid-cols-2 gap-2">
      <Button variant="outline" disabled={off} onClick={() => act(() => printer.height(1))}><ArrowUpFromLine />{t('Raise pen')}</Button>
      <Button variant="outline" disabled={off} onClick={() => act(() => printer.height(-1))}><ArrowDownToLine />{t('Lower')}</Button>
    </div>
    </div>
  )
}

/** The bed from above. A tap moves the pen tip to that place. */
export function BedMap() {
  const p = usePrinter(), s = p.s, L = p.m?.lim ?? [0, 0, 325, 325], S = 331, y = (v: number) => S - v, pad = s.padMode === 'station' ? padOnBed(s) : null, off = !!p.busy || !p.homed
  const px = p.pos[0] + s.dx, py = p.pos[1] + s.dy, q = s.paper
  return (
    <div className="flex size-full items-center justify-center p-3">
      <svg viewBox={`-4 -4 ${S + 8} ${S + 8}`} role="img" aria-label={t('Bed map')} className={cn('max-h-full max-w-full select-none', off ? 'opacity-60' : 'cursor-crosshair')}
        onClick={e => { if (off) return; const m = e.currentTarget.getScreenCTM()!.inverse(), t = new DOMPoint(e.clientX, e.clientY).matrixTransform(m); void act(() => printer.goBed(t.x, S - t.y)) }}>
        <rect width={S} height={S} rx={10} className="fill-zinc-700 dark:fill-zinc-800" />
        {Array.from({ length: 6 }, (_, i) => <path key={i} d={`M${(i + .5) * 60} 0V${S}M0 ${(i + .5) * 60}H${S}`} className="stroke-white/8" strokeWidth={1} />)}
        <rect x={Math.max(0, L[0] + s.dx)} y={y(Math.min(S, L[3] + s.dy))} width={Math.min(S, L[2] + s.dx) - Math.max(0, L[0] + s.dx)} height={Math.min(S, L[3] + s.dy) - Math.max(0, L[1] + s.dy)} className="fill-white/6 stroke-white/40" strokeDasharray="5 5" />
        {q && <><rect x={q[0] + s.dx} y={y(q[3] + s.dy)} width={q[2] - q[0]} height={q[3] - q[1]} className="fill-white" /><text x={(q[0] + q[2]) / 2 + s.dx} y={y((q[1] + q[3]) / 2 + s.dy)} textAnchor="middle" fontSize={13} className="fill-zinc-500">{t('paper')}</text></>}
        {pad && <><rect x={pad[0]} y={y(pad[3])} width={pad[2] - pad[0]} height={pad[3] - pad[1]} rx={2} className="fill-amber-400" /><text x={(pad[0] + pad[2]) / 2} y={y(pad[3]) - 4} textAnchor="middle" fontSize={11} className="fill-amber-300">{t('foam')}</text></>}
        {p.homed && <g className="stroke-rose-500" strokeWidth={2.5} fill="none"><circle cx={px} cy={y(py)} r={7} /><path d={`M${px - 13} ${y(py)}h26M${px} ${y(py) - 13}v26`} /></g>}
        <text x={S / 2} y={S - 6} textAnchor="middle" fontSize={11} className="fill-white/60">{t('front')}</text>
      </svg>
    </div>
  )
}
