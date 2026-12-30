import { t } from '@/core/i18n'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Camera, Crop as CropIcon, Dices, Eraser, FileUp, FolderHeart, ImagePlus, Maximize, Pencil, Redo2, RotateCcw, RotateCw, Save, Shapes, Trash2, Type, Undo2, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { GROUPS, PRESET, STYLES, type ArtOpts, type Ctl, type Frame, type GroupId } from '@/core/art'
import { LAYOUT, bbox, type Line, type Rect } from '@/core/geo'
import { FONTS, SHAPES, TEXT, loadFont, shape, textLines, type FontId, type ShapeId, type TextOpts, type TextWay } from '@/core/input'
import { cn } from '@/lib/utils'
import { KIND } from '@/platform'
import { act, saved, type Saved } from '@/store'
import { FULL, type Crop, type Studio } from '@/studio'
import { Ask, More, Pick, Range } from './bits'
import { Thumb } from './preview'

type Box = 'text' | 'shape' | 'saved' | 'crop' | 'save' | null
export function ArtPanel({ st, rub, setRub, brush, setBrush, paint, next }: { st: Studio; rub: boolean; setRub: (v: boolean) => void; brush: number; setBrush: (v: number) => void; paint: () => void; next: () => void }) {
  const [open, setOpen] = useState<Box>(null), file = useRef<HTMLInputElement>(null), cam = useRef<HTMLInputElement>(null), any = useRef<HTMLInputElement>(null)
  const pick = (f?: File | null) => { if (f) void act(() => st.openFile(f)) }
  const input = <>
    <input ref={file} type="file" hidden accept={KIND === 'android' ? 'image/*' : 'image/*,.svg,.gcode,.nc,.gco,.ngc'} onChange={e => { pick(e.target.files?.[0]); e.target.value = '' }} />
    <input ref={any} type="file" hidden accept="*/*" onChange={e => { pick(e.target.files?.[0]); e.target.value = '' }} />
    <input ref={cam} type="file" hidden accept="image/*" capture="environment" onChange={e => { pick(e.target.files?.[0]); e.target.value = '' }} />
  </>
  const more = (
    <div className="grid grid-cols-2 gap-2">
      <Button variant="outline" onClick={() => { st.blank(); paint() }}><Pencil />{t('Draw by hand')}</Button>
      <Button variant="outline" onClick={() => setOpen('text')}><Type />{t('Text')}</Button>
      <Button variant="outline" onClick={() => setOpen('shape')}><Shapes />{t('Shapes')}</Button>
      <Button variant="outline" onClick={() => setOpen('saved')}><FolderHeart />{t('Saved')}</Button>
      {KIND !== 'desktop' && <Button variant="outline" onClick={() => cam.current!.click()}><Camera />{t('Take photo')}</Button>}
      {KIND !== 'desktop' && <Button variant="outline" onClick={() => any.current!.click()}><FileUp />{t('G-code or SVG')}</Button>}
    </div>
  )
  const dialogs = <>
    <TextBox open={open === 'text'} close={() => setOpen(null)} st={st} /><ShapeBox open={open === 'shape'} close={() => setOpen(null)} st={st} /><SavedBox open={open === 'saved'} close={() => setOpen(null)} st={st} />
    <SaveBox open={open === 'save'} close={() => setOpen(null)} st={st} />{st.src?.kind === 'image' && open === 'crop' && <CropBox close={() => setOpen(null)} st={st} bmp={st.src.bmp} />}
  </>
  if (!st.src) return (
    <div className="grid gap-3">
      {input}
      <button type="button" onClick={() => file.current!.click()} className="grid min-h-40 place-items-center gap-1 rounded-xl border-2 border-dashed p-6 text-center outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
        <ImagePlus className="size-8" /><span className="text-base font-semibold">{t('Add image')}</span><span className="text-sm text-muted-foreground">{KIND === 'android' ? t('Photo, drawing or logo') : t('Photo, drawing, logo, SVG or G-code')}</span>
      </button>
      {more}{dialogs}
    </div>
  )
  const img = st.src.kind === 'image', words = st.src.kind === 'lines' && st.src.text, size = st.planned?.plan.size
  return (
    <div className="grid grid-cols-1 gap-6">
      {input}
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 truncate font-semibold">{st.src.name}</p>
        <Button variant="outline" size="icon" aria-label={t('Save drawing')} disabled={!st.all().length} onClick={() => setOpen('save')}><Save /></Button>
        <Button variant="outline" onClick={() => { setRub(false); st.clear() }}><FileUp />{t('New drawing')}</Button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" disabled={!st.box} onClick={paint}><Pencil />{t('Draw by hand')}</Button>
        <Button variant="outline" onClick={() => setOpen('text')}><Type />{words ? t('Edit text') : t('Add text')}</Button>
      </div>
      {img && <StyleSection st={st} off={() => setRub(false)} crop={() => setOpen('crop')} />}
      <section className="grid gap-3">
        <h2 className="font-semibold">{t('On paper')}</h2>
        <Range label={t('Size')} value={Math.round(st.lay.scale * 100)} min={5} max={200} show={v => size ? `${v} %, ${Math.round(size[0] / 10)} × ${Math.round(size[1] / 10)} cm` : v + ' %'} onChange={v => st.setLay({ ...st.lay, scale: v / 100 })} />
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => st.setLay({ ...st.lay, rot: (st.lay.rot + 90) % 360 })}><RotateCw />{t('Rotate')}</Button>
          <Button variant="outline" onClick={() => st.setLay(LAYOUT)}><Maximize />{t('Fit paper')}</Button>
          <Button variant={rub ? 'default' : 'outline'} aria-pressed={rub} onClick={() => setRub(!rub)}><Eraser />{t('Eraser')}</Button>
          <Button variant="outline" disabled={!st.undos} onClick={st.back}><Undo2 />{t('Undo')}</Button>
          {st.redos > 0 && <Button variant="outline" className="col-span-2" onClick={st.again}><Redo2 />{t('Redo')}</Button>}
        </div>
        {rub && <Range label={t('Eraser size')} value={brush} min={1} max={25} show={v => v + ' mm'} onChange={setBrush} />}
        <p className="text-sm text-muted-foreground">{rub ? t('Rub over the lines you do not want.') : KIND === 'android' ? t('Drag the drawing with one finger, resize it with two.') : t('Drag the drawing with the mouse, resize it with the wheel.')}</p>
      </section>
      <Button size="lg" disabled={!st.planned} onClick={() => { setRub(false); next() }}>{t('Continue to printer')}</Button>
      {dialogs}
    </div>
  )
}

const FRAMES: { id: Frame; name: string }[] = [{ id: 'none', name: 'None' }, { id: 'single', name: 'Single' }, { id: 'double', name: 'Double' }, { id: 'oval', name: 'Oval' }]
function StyleSection({ st, off, crop }: { st: Studio; off: () => void; crop: () => void }) {
  const o = st.opts, set = (d: Partial<ArtOpts>) => st.setOpts({ ...o, ...d }), now = STYLES.find(x => x.id === st.style)!, [g, setG] = useState<GroupId>(now.group), c = now.ctl
  useEffect(() => setG(STYLES.find(x => x.id === st.style)!.group), [st.src])                                       // eslint-disable-line react-hooks/exhaustive-deps
  const R = (k: Exclude<Ctl, 'seed' | 'word'>) => c[k] && <Range key={k} label={t(c[k]!)} value={o[k]} min={k === 'angle' ? -90 : 0} max={k === 'angle' ? 90 : 100} show={k === 'angle' ? v => v + '°' : undefined} onChange={v => set({ [k]: v })} />
  const plain = JSON.stringify({ ...o, word: '' }) === JSON.stringify(PRESET)
  return (
    <section className="grid gap-3">
      <h2 className="font-semibold">{t('Style')}</h2>
      <Pick label={t('Style group')} cols={2} value={g} items={GROUPS} onPick={setG} />
      <div role="radiogroup" aria-label={t('Style')} className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {STYLES.filter(x => x.group === g).map(x => (
          <button key={x.id} type="button" role="radio" aria-checked={st.style === x.id} title={t(x.hint)} onClick={() => { off(); void act(async () => st.setStyle(x.id)) }}
            className={cn('grid gap-1 rounded-lg border p-1.5 text-center text-sm font-medium outline-none transition-shadow focus-visible:ring-3 focus-visible:ring-ring/50', st.style === x.id ? 'border-primary ring-2 ring-primary' : 'hover:bg-muted')}>
            <Thumb lines={x.id === 'blank' ? [] : st.thumbs[x.id]} />{t(x.name)}
          </button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground"><b className="font-medium text-foreground">{t(now.name)}.</b> {t(now.hint)}.</p>
      {c.word && <Input aria-label={t('Text the image is made of')} value={o.word} placeholder={t('I LOVE YOU')} onChange={e => set({ word: e.target.value })} />}
      {R('detail')}{R('dark')}
      {st.style !== 'blank' && <More label={t('More settings')}>
        {R('size')}{R('angle')}{R('clean')}
        {now.photo && <Range label={t('Fade edges')} value={o.fade} min={0} max={100} onChange={fade => set({ fade })} />}
        <Range label={t('Brightness')} value={o.light} min={0} max={100} onChange={light => set({ light })} />
        <Range label={t('Contrast')} value={o.contrast} min={0} max={100} onChange={contrast => set({ contrast })} />
        <Range label={t('Smooth out small details')} value={o.soft} min={0} max={100} onChange={soft => set({ soft })} />
        {now.photo && <Range label={t('Add outlines')} value={o.edge} min={0} max={100} onChange={edge => set({ edge })} />}
        <Range label={t('Shaky hand')} value={o.wob} min={0} max={100} onChange={wob => set({ wob })} />
        <p className="text-sm font-medium">{t('Frame')}</p><Pick label={t('Frame')} cols={4} value={o.frame} items={FRAMES} onPick={frame => set({ frame })} />
        <label className="flex min-h-11 items-center gap-3 text-sm font-medium"><Switch checked={o.invert} onCheckedChange={invert => set({ invert })} />{t('Invert black and white')}</label>
      </More>}
      <div className="flex flex-wrap gap-2">
        {c.seed && <Button variant="outline" onClick={() => set({ seed: 1 + Math.floor(Math.random() * 1e6) })}><Dices />{t(c.seed)}</Button>}
        <Button variant={st.solo ? 'default' : 'outline'} aria-pressed={st.solo} disabled={st.cutting} onClick={() => act(st.person)}><UserRound />{st.cutting ? t('Removing background…') : t('Person only')}</Button>
        <Button variant="outline" onClick={crop}><CropIcon />{t('Crop')}</Button>
        {!plain && <Button variant="outline" onClick={() => st.setOpts({ ...PRESET, word: o.word })}><RotateCcw />{t('Reset')}</Button>}
      </div>
    </section>
  )
}

const WAYS: { id: TextWay; name: string }[] = [{ id: 'single', name: 'Thin' }, { id: 'outline', name: 'Outline' }, { id: 'solid', name: 'Solid' }], ALIGN: { id: TextOpts['align']; name: string }[] = [{ id: 'left', name: 'Left' }, { id: 'center', name: 'Center' }, { id: 'right', name: 'Right' }]
type Where = 'top' | 'mid' | 'end'
const WHERE: { id: Where; name: string }[] = [{ id: 'top', name: 'Above' }, { id: 'mid', name: 'Over' }, { id: 'end', name: 'Below' }]
function TextBox({ open, close, st }: { open: boolean; close: () => void; st: Studio }) {
  const [o, put] = useState<TextOpts>(TEXT), [l, setL] = useState<Line[]>([]), [mine, setMine] = useState(''), [where, setWhere] = useState<Where>('end'), [size, setSize] = useState(60), file = useRef<HTMLInputElement>(null)
  const set = (d: Partial<TextOpts>) => put(v => ({ ...v, ...d })), old = st.src?.kind === 'lines' ? st.src.text : undefined, add = !!st.src && !old && !!st.box, fonts = mine ? [...FONTS, { id: 'custom' as FontId, name: mine, css: '', w: 400, way: 'outline' as TextWay }] : FONTS
  useEffect(() => { if (open && old) put(old) }, [open])                                                            // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!open || !o.t.trim()) { setL([]); return } let on = true; const t = setTimeout(() => void act(async () => { const x = await textLines(o); if (on) setL(x) }), 150); return () => { on = false; clearTimeout(t) } }, [open, o])
  const make = () => act(async () => { const x = await textLines(o), all = { ...o }; const lay = old && st.lay; st.showLines(o.t.trim().replace(/\s+/g, ' ').slice(0, 30), x, undefined, all); if (lay) st.setLay(lay); close() })
  const join = () => act(async () => {
    const x = await textLines(o), a = bbox(x), b = st.box!, k = (b[2] - b[0]) * size / 100 / Math.max(a[2] - a[0], 1e-6), w = (a[2] - a[0]) * k, h = (a[3] - a[1]) * k, gap = Math.max(b[2] - b[0], b[3] - b[1]) * .04
    const X = (b[0] + b[2] - w) / 2, Y = where === 'top' ? b[1] - gap - h : where === 'end' ? b[3] + gap : (b[1] + b[3] - h) / 2
    const n: Rect = [Math.min(b[0], X), Math.min(b[1], Y), Math.max(b[2], X + w), Math.max(b[3], Y + h)]; st.add(x.map(q => q.map(p => [X + (p[0] - a[0]) * k, Y + (p[1] - a[1]) * k])), n); close()
  })
  return (
    <Dialog open={open} onOpenChange={v => { if (!v) close() }}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
      <DialogHeader><DialogTitle>{t('Text')}</DialogTitle></DialogHeader>
      <Textarea aria-label={t('Text')} rows={3} value={o.t} onChange={e => set({ t: e.target.value })} placeholder={t('Happy birthday!')} className="text-base" />
      <div className="rounded-lg border p-1"><Thumb wide lines={l} /></div>
      <input ref={file} type="file" hidden accept=".ttf,.otf,.woff,.woff2" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void act(async () => { setMine(await loadFont(f)); set({ font: 'custom', way: 'outline' }) }) }} />
      <Pick label={t('Font')} cols={3} value={o.font} items={fonts} onPick={font => set({ font, way: fonts.find(x => x.id === font)!.way })} />
      <Button variant="outline" onClick={() => file.current!.click()}><FileUp />{t('Add your own font')}</Button>
      {o.font !== 'single' && <Pick label={t('Letter style')} cols={3} value={o.way} items={WAYS} onPick={way => set({ way })} />}
      <More label={t('More settings')}>
        <Pick label={t('Alignment')} cols={3} value={o.align} items={ALIGN} onPick={align => set({ align })} />
        <Range label={t('Letter spacing')} value={o.gap} min={-10} max={100} onChange={gap => set({ gap })} />
        <Range label={t('Row spacing')} value={o.lead} min={0} max={150} onChange={lead => set({ lead })} />
        <Range label={t('Slant')} value={o.slant} min={-30} max={30} show={v => v + '°'} onChange={slant => set({ slant })} />
        <Range label={t('Arc')} value={o.arc} min={-100} max={100} onChange={arc => set({ arc })} />
      </More>
      {add && <div className="grid gap-3 border-t pt-4"><p className="text-sm font-medium">{t('Place in the drawing')}</p><Pick label={t('Place in the drawing')} cols={3} value={where} items={WHERE} onPick={setWhere} /><Range label={t('Text width')} value={size} min={10} max={100} show={v => v + ' %'} onChange={setSize} /></div>}
      <DialogFooter>{add ? <><Button variant="outline" disabled={!o.t.trim()} onClick={make}>{t('Text only')}</Button><Button disabled={!o.t.trim()} onClick={join}>{t('Add to drawing')}</Button></> : <Button disabled={!o.t.trim()} onClick={make}>{old ? t('Edit text') : t('Make drawing')}</Button>}</DialogFooter>
    </DialogContent></Dialog>
  )
}
function ShapeBox({ open, close, st }: { open: boolean; close: () => void; st: Studio }) {
  const [seed, set] = useState(3)
  return (
    <Dialog open={open} onOpenChange={v => { if (!v) close() }}><DialogContent>
      <DialogHeader><DialogTitle>{t('Shapes')}</DialogTitle></DialogHeader>
      <div className="grid grid-cols-3 gap-2">{open && SHAPES.map(s => <ShapeCard key={s.id} id={s.id} name={t(s.name)} seed={seed} go={l => { st.showLines(t(s.name), l); close() }} />)}</div>
      <DialogFooter><Button variant="outline" onClick={() => set(1 + Math.floor(Math.random() * 1e6))}><Dices />{t('Different one')}</Button></DialogFooter>
    </DialogContent></Dialog>
  )
}
function ShapeCard({ id, name, seed, go }: { id: ShapeId; name: string; seed: number; go: (l: ReturnType<typeof shape>) => void }) {
  const [l, set] = useState(() => shape(id, seed)); useEffect(() => set(shape(id, seed)), [id, seed])
  return <button type="button" onClick={() => go(l)} className="grid gap-1 rounded-lg border p-1.5 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"><Thumb lines={l} />{name}</button>
}
function SaveBox({ open, close, st }: { open: boolean; close: () => void; st: Studio }) {
  const [n, set] = useState(''); useEffect(() => { if (open) set(st.src?.name ?? '') }, [open, st.src])
  const svg = () => {
    const p = st.planned!.plan, d = p.lines.map(l => 'M' + l.map(q => `${q[0]} ${(p.h - q[1]).toFixed(2)}`).join('L')).join('')
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([`<svg xmlns="http://www.w3.org/2000/svg" width="${p.w}mm" height="${p.h}mm" viewBox="0 0 ${p.w} ${p.h}"><path d="${d}" fill="none" stroke="#000" stroke-width=".4" stroke-linecap="round" stroke-linejoin="round"/></svg>`], { type: 'image/svg+xml' })); a.download = (n.trim() || 'drawing') + '.svg'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000)
  }
  return (
    <Dialog open={open} onOpenChange={v => { if (!v) close() }}><DialogContent>
      <DialogHeader><DialogTitle>{t('Save drawing')}</DialogTitle></DialogHeader>
      <Input aria-label={t('Name')} value={n} onChange={e => set(e.target.value)} />
      <DialogFooter>
        {KIND !== 'android' && <Button variant="outline" disabled={!st.planned} onClick={svg}>{t('As SVG')}</Button>}
        <Button disabled={!n.trim()} onClick={() => act(async () => { await saved.put({ id: Date.now().toString(36), name: n.trim(), when: Date.now(), lines: st.all(), box: st.box! }); toast.success(t('Drawing saved')); close() })}>{t('Save')}</Button>
      </DialogFooter>
    </DialogContent></Dialog>
  )
}
function SavedBox({ open, close, st }: { open: boolean; close: () => void; st: Studio }) {
  const [l, set] = useState<Saved[] | null>(null), [del, setDel] = useState<Saved | null>(null), load = () => act(async () => set(await saved.all()))
  useEffect(() => { if (open) void load() }, [open])
  return (
    <Dialog open={open} onOpenChange={v => { if (!v) close() }}><DialogContent className="max-h-[85dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>{t('Saved drawings')}</DialogTitle></DialogHeader>
      {l?.length === 0 && <p className="text-muted-foreground">{t('No saved drawings yet. When you make one you like, press the save button.')}</p>}
      <div className="grid grid-cols-2 gap-2">{l?.map(a => (
        <div key={a.id} className="min-w-0 rounded-lg border p-1.5">
          <button type="button" className="block w-full rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50" aria-label={t('Open {0}', a.name)} onClick={() => { st.showLines(a.name, a.lines, a.box); close() }}><Thumb lines={a.lines} /></button>
          <div className="flex items-center"><span className="min-w-0 flex-1 truncate pl-1 font-medium">{a.name}</span><Button variant="ghost" size="icon-sm" aria-label={t('Delete {0}', a.name)} onClick={() => setDel(a)}><Trash2 /></Button></div>
        </div>
      ))}</div>
      <Ask open={!!del} title={t('Delete “{0}”?', del?.name ?? '')} text={t('The drawing is deleted from this device for good.')} yes={t('Delete')} danger onClose={() => setDel(null)} onYes={() => act(async () => { await saved.del(del!.id); await load() })} />
    </DialogContent></Dialog>
  )
}
function CropBox({ close, st, bmp }: { close: () => void; st: Studio; bmp: ImageBitmap }) {
  const [c, set] = useState<Crop>(st.crop), box = useRef<HTMLDivElement>(null), drag = useRef<{ k: string; x: number; y: number; c: Crop } | null>(null)
  const paint = useCallback((e: HTMLCanvasElement | null) => { if (!e) return; const k = Math.min(1, 900 / Math.max(bmp.width, bmp.height)); e.width = bmp.width * k; e.height = bmp.height * k; e.getContext('2d')!.drawImage(bmp, 0, 0, e.width, e.height) }, [bmp])   // the dialog appears only after the first render, so the image goes through a ref
  const down = (k: string) => (e: React.PointerEvent) => { e.stopPropagation(); box.current!.setPointerCapture(e.pointerId); drag.current = { k, x: e.clientX, y: e.clientY, c } }
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return
    const r = box.current!.getBoundingClientRect(), dx = (e.clientX - d.x) / r.width, dy = (e.clientY - d.y) / r.height, n = [...d.c] as Crop, cl = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
    if (d.k === 'm') { const x = cl(dx, -n[0], 1 - n[2]), y = cl(dy, -n[1], 1 - n[3]); n[0] += x; n[2] += x; n[1] += y; n[3] += y }
    if (d.k.includes('l')) n[0] = cl(n[0] + dx, 0, n[2] - .08); if (d.k.includes('r')) n[2] = cl(n[2] + dx, n[0] + .08, 1); if (d.k.includes('t')) n[1] = cl(n[1] + dy, 0, n[3] - .08); if (d.k.includes('b')) n[3] = cl(n[3] + dy, n[1] + .08, 1)
    set(n)
  }
  return (
    <Dialog open onOpenChange={v => { if (!v) close() }}><DialogContent className="sm:max-w-xl">
      <DialogHeader><DialogTitle>{t('Crop image')}</DialogTitle></DialogHeader>
      <div className="flex justify-center overflow-hidden px-3 py-2">
        <div ref={box} className="relative touch-none select-none" onPointerMove={move} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
          <canvas ref={paint} className="block max-h-[55dvh] max-w-full rounded-sm" />
          <div className="absolute cursor-move border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,.5)]" style={{ left: c[0] * 100 + '%', top: c[1] * 100 + '%', right: (1 - c[2]) * 100 + '%', bottom: (1 - c[3]) * 100 + '%' }} onPointerDown={down('m')}>
            {['lt', 'rt', 'lb', 'rb'].map(k => <span key={k} onPointerDown={down(k)} className={cn('absolute grid size-11 place-items-center', k[0] === 'l' ? '-left-5.5 cursor-nwse-resize' : '-right-5.5', k[1] === 't' ? '-top-5.5' : '-bottom-5.5', (k === 'rt' || k === 'lb') && 'cursor-nesw-resize', k === 'rb' && 'cursor-nwse-resize')}><i className="size-4 rounded-full bg-white shadow ring-2 ring-black/40" /></span>)}
          </div>
        </div>
      </div>
      <DialogFooter><Button variant="outline" onClick={() => set(FULL)}><RotateCcw />{t('Whole image')}</Button><Button onClick={() => { st.setCrop(c); close() }}>{t('Crop')}</Button></DialogFooter>
    </DialogContent></Dialog>
  )
}
