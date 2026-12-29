import { useCallback, useEffect, useRef, useState } from 'react'
import { PRESET, STYLES, guessPhoto, type ArtOpts, type Gray, type StyleId } from './core/art'
import { LAYOUT, bbox, rub, unmap, type Layout, type Line, type Plan, type Pt, type Rect } from './core/geo'
import { gcodeLines, grayOf, svgLines } from './core/input'
import type { Settings } from './core/settings'
import { printer } from './store'

export type Crop = [number, number, number, number]
export type Src = { kind: 'image'; bmp: ImageBitmap; name: string } | { kind: 'lines'; name: string }
export interface Planned { plan: Plan; lay: Layout }
export const FULL: Crop = [0, 0, 1, 1]

/** Uvek računa samo poslednji zahtev; stari odbacuje. */
class Artist {
  private w = new Worker(new URL('./art.worker.ts', import.meta.url), { type: 'module' }); private n = 0; private busy = false; private next: (() => void) | null = null
  constructor(private done: (id: StyleId, lines: Line[] | null, more: boolean) => void) { this.w.onmessage = e => { this.busy = false; const q = this.next; this.next = null; if (e.data.n === this.n || q) this.done(e.data.id, e.data.lines ?? null, !!q); q?.() } }
  ask(id: StyleId, im: Gray, o: ArtOpts) { const n = ++this.n, go = () => { this.busy = true; this.w.postMessage({ n, id, im, o }) }; if (this.busy) this.next = go; else go() }
  end() { this.w.terminate() }
}

export function useStudio(s: Settings) {
  const [src, setSrc] = useState<Src | null>(null), [crop, setCrop] = useState<Crop>(FULL), [style, setStyle] = useState<StyleId>('skica'), [opts, setOpts] = useState<ArtOpts>(PRESET)
  const [lines, setLines] = useState<Line[] | null>(null), [box, setBox] = useState<Rect | null>(null), [thumbs, setThumbs] = useState<Partial<Record<StyleId, Line[]>>>({}), [busy, setBusy] = useState(false)
  const [lay, setLay] = useState<Layout>(LAYOUT), [planned, setPlanned] = useState<Planned | null>(null), [planErr, setPlanErr] = useState(''), undo = useRef<Line[][]>([]), [undos, setUndos] = useState(0)
  const main = useRef<Artist | null>(null), gray = useRef<Gray | null>(null)
  const put = useCallback((l: Line[] | null) => { undo.current = []; setUndos(0); setLines(l); setBox(l?.length ? bbox(l) : null) }, [])

  useEffect(() => { const a = new Artist((_, l, more) => { put(l ?? []); if (!more) setBusy(false) }); main.current = a; return () => a.end() }, [put])
  // nova slika ili isecanje: veliki crtež i sličice svih stilova
  useEffect(() => {
    if (src?.kind !== 'image') return
    const g = grayOf(src.bmp, crop, 900), small = grayOf(src.bmp, crop, 420); gray.current = g; setThumbs({})
    setBusy(true); main.current!.ask(style, g, opts)
    const todo = STYLES.map(x => x.id), a = new Artist((id, l) => { setThumbs(t => ({ ...t, [id]: l ?? [] })); step() }), step = () => { const id = todo.shift(); if (id) a.ask(id, small, { ...PRESET, detail: 40, invert: opts.invert }); else a.end() }
    step(); return () => a.end()
    // stil i klizači imaju svoj efekat ispod
  }, [src, crop, opts.invert])                                                                                   // eslint-disable-line react-hooks/exhaustive-deps
  const first = useRef(true)
  useEffect(() => { if (first.current) { first.current = false; return } if (src?.kind === 'image' && gray.current) { setBusy(true); main.current!.ask(style, gray.current, opts) } }, [style, opts])   // eslint-disable-line react-hooks/exhaustive-deps

  const key = [s.padMode, s.pad, s.paper, s.paperId, s.land, s.margin, s.corner, s.square, s.draw, s.travel, s.accel, s.lift].join()
  useEffect(() => {
    if (!lines) { setPlanned(null); setPlanErr(''); return }
    const t = setTimeout(() => {
      try { setPlanned({ plan: printer.plan(lines, lay, box), lay }); setPlanErr('') } catch (e) { setPlanned(null); setPlanErr(e instanceof Error ? e.message : String(e)) }
    }, 70)
    return () => clearTimeout(t)
  }, [lines, lay, box, key])

  const showLines = useCallback((name: string, l: Line[], b?: Rect) => { setSrc({ kind: 'lines', name }); setThumbs({}); setBusy(false); setLay(LAYOUT); put(l); if (b) setBox(b) }, [put])
  const openFile = useCallback(async (f: File) => {
    const n = f.name.toLowerCase(), name = f.name.replace(/\.[^.]+$/, '')
    if (n.endsWith('.svg') || f.type === 'image/svg+xml') return showLines(name, svgLines(await f.text()))
    if (/\.(gcode|nc|gco|ngc)$/.test(n)) return showLines(name, gcodeLines(await f.text()))
    let bmp: ImageBitmap
    try { bmp = await createImageBitmap(f, { imageOrientation: 'from-image' }) } catch { throw Error('Ovu sliku ne mogu da otvorim. Probaj JPG, PNG, SVG ili G-code') }
    if (Math.max(bmp.width, bmp.height) > 2400) { const k = 2400 / Math.max(bmp.width, bmp.height), b = bmp; bmp = await createImageBitmap(b, { resizeWidth: Math.round(b.width * k), resizeHeight: Math.round(b.height * k), resizeQuality: 'high' }); b.close() }
    setStyle(guessPhoto(grayOf(bmp, FULL, 300)) ? 'skica' : 'crtez'); setOpts(PRESET); setCrop(FULL); setLay(LAYOUT); put(null); setSrc({ kind: 'image', bmp, name })
  }, [put, showLines])
  const stroke = useRef(false)
  const erase = useCallback((c: Pt, r: number, start: boolean) => { if (start) stroke.current = false; setLines(l => { if (!l) return l; const n = rub(l, c, r); if (n !== l && !stroke.current) { stroke.current = true; undo.current.push(l); setTimeout(() => setUndos(undo.current.length)) } return n }) }, [])
  const eraseMm = useCallback((p: Plan, q: Pt, r: number, start: boolean) => erase(unmap(p, q), r / p.map.k, start), [erase])
  const back = useCallback(() => { const l = undo.current.pop(); if (l) setLines(l); setUndos(undo.current.length) }, [])
  return { src, crop, setCrop, style, setStyle, opts, setOpts, lines, box, thumbs, busy, lay, setLay, planned, planErr, openFile, showLines, eraseMm, back, undos, clear: () => { setSrc(null); put(null); setThumbs({}) } }
}
export type Studio = ReturnType<typeof useStudio>
