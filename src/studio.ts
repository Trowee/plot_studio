import { t } from './core/i18n'
import { useCallback, useEffect, useRef, useState } from 'react'
import { PRESET, STYLES, guessPhoto, type ArtOpts, type Gray, type StyleId } from './core/art'
import { LAYOUT, bbox, rub, unmap, type Layout, type Line, type Plan, type Pt, type Rect } from './core/geo'
import { gcodeLines, grayOf, isGcode, part, soloGray, svgLines, type TextOpts } from './core/input'
import { paperSize, type Settings } from './core/settings'
import { cutPerson, type Cut } from './person'
import { printer } from './store'

export type Crop = [number, number, number, number]
export type Src = { kind: 'image'; bmp: ImageBitmap; name: string } | { kind: 'lines'; name: string; text?: TextOpts }
export interface Planned { plan: Plan; lay: Layout }
export const FULL: Crop = [0, 0, 1, 1]
const BIG = 900
/** lines come from the style, extra is added by hand or as text and stays when the style changes. */
interface Art { lines: Line[] | null; extra: Line[]; box: Rect | null }
type Snap = Art
const NONE: Art = { lines: null, extra: [], box: null }

/** Always computes only the latest request and drops the older ones. */
class Artist {
  private w = new Worker(new URL('./art.worker.ts', import.meta.url), { type: 'module' }); private n = 0; private busy = false; private next: (() => void) | null = null
  constructor(private done: (id: StyleId, lines: Line[] | null, more: boolean) => void) { this.w.onmessage = e => { this.busy = false; const q = this.next; this.next = null; if (e.data.n === this.n || q) this.done(e.data.id, e.data.lines ?? null, !!q); q?.() } }
  ask(id: StyleId, im: Gray, o: ArtOpts) { const n = ++this.n, go = () => { this.busy = true; this.w.postMessage({ n, id, im, o: { ...o, word: o.word.trim() || t('I LOVE YOU') } }) }; if (this.busy) this.next = go; else go() }
  end() { this.w.terminate() }
}

export function useStudio(s: Settings) {
  const [src, setSrc] = useState<Src | null>(null), [crop, setCropOnly] = useState<Crop>(FULL), [style, setStyle] = useState<StyleId>('sketch'), [opts, setOpts] = useState<ArtOpts>(PRESET)
  const [art, show] = useState<Art>(NONE), now = useRef<Art>(NONE), [thumbs, setThumbs] = useState<Partial<Record<StyleId, Line[]>>>({}), [busy, setBusy] = useState(false), [hold, setHold] = useState(false)
  const [lay, setLay] = useState<Layout>(LAYOUT), [planned, setPlanned] = useState<Planned | null>(null), [planErr, setPlanErr] = useState(''), undo = useRef<Snap[]>([]), redo = useRef<Snap[]>([]), [steps, setSteps] = useState([0, 0])
  const [solo, setSolo] = useState<Cut | null>(null), kept = useRef<{ of: ImageBitmap; cut: Cut } | null>(null), [cutting, setCutting] = useState(false)
  const main = useRef<Artist | null>(null), gray = useRef<Gray | null>(null)
  const count = () => setSteps([undo.current.length, redo.current.length])
  const set = useCallback((d: Partial<Art>) => { now.current = { ...now.current, ...d }; show(now.current) }, [])
  /** A change that Undo reverts. */
  const change = useCallback((d: Partial<Art>) => { undo.current.push(now.current); if (undo.current.length > 200) undo.current.shift(); redo.current = []; count(); set(d) }, [set])
  const put = useCallback((lines: Line[] | null, extra = now.current.extra, box?: Rect) => {
    undo.current = []; redo.current = []; count(); const all = [...lines ?? [], ...extra], g = gray.current
    set({ lines, extra, box: box ?? (all.length ? bbox(all) : lines && g ? [0, 0, g.w, g.h] : null) })
  }, [set])

  useEffect(() => { const a = new Artist((_, l, more) => { put(l ?? []); if (!more) setBusy(false) }); main.current = a; return () => a.end() }, [put])
  // new image or crop: the large drawing and thumbnails of all styles
  useEffect(() => {
    if (src?.kind !== 'image') return
    const look = (max: number) => solo ? soloGray(solo.bmp, crop, max, opts.invert, solo.face) : grayOf(src.bmp, crop, max), g = look(BIG), small = look(420); gray.current = g; setThumbs({})
    setBusy(true); main.current!.ask(style, g, opts)
    const todo = STYLES.map(x => x.id).filter(x => x !== 'blank'), a = new Artist((id, l) => { setThumbs(t => ({ ...t, [id]: l ?? [] })); step() }), step = () => { const id = todo.shift(); if (id) a.ask(id, small, { ...PRESET, detail: 40, invert: opts.invert }); else a.end() }
    step(); return () => a.end()
    // style and sliders have their own effect below
  }, [src, crop, opts.invert, solo])                                                                                   // eslint-disable-line react-hooks/exhaustive-deps
  const first = useRef(true)
  useEffect(() => { if (first.current) { first.current = false; return } if (src?.kind === 'image' && gray.current) { setBusy(true); main.current!.ask(style, gray.current, opts) } }, [style, opts])   // eslint-disable-line react-hooks/exhaustive-deps

  const key = [s.padMode, s.pad, s.paper, s.paperId, s.land, s.margin, s.corner, s.square, s.draw, s.travel, s.accel, s.lift].join()
  useEffect(() => {
    const all = [...art.lines ?? [], ...art.extra]
    if (!all.length) { setPlanned(null); setPlanErr(''); return }
    if (hold) return
    const t = setTimeout(() => {
      try { setPlanned({ plan: printer.plan(all, lay, art.box), lay }); setPlanErr('') } catch (e) { setPlanned(null); setPlanErr(e instanceof Error ? e.message : String(e)) }
    }, 70)
    return () => clearTimeout(t)
  }, [art, lay, key, hold])

  const showLines = useCallback((name: string, l: Line[], b?: Rect, text?: TextOpts) => { gray.current = null; setSolo(null); setSrc({ kind: 'lines', name, text }); setThumbs({}); setBusy(false); setLay(LAYOUT); put(l, [], b) }, [put])
  /** Blank canvas the size of the paper, 1 unit = 1 mm. */
  const blank = useCallback(() => { const [w, h] = paperSize(s); showLines(t('My drawing'), [], [0, 0, Math.max(10, w - 2 * s.margin), Math.max(10, h - 2 * s.margin)]) }, [showLines, s])
  const openFile = useCallback(async (f: File) => {
    const n = f.name.toLowerCase(), name = f.name.replace(/\.[^.]+$/, '')
    if (n.endsWith('.svg') || f.type === 'image/svg+xml') return showLines(name, svgLines(await f.text()))
    if (/\.(gcode|nc|gco|ngc|g)$/.test(n) || !f.type.startsWith('image/') && isGcode(await f.slice(0, 20000).text())) return showLines(name, gcodeLines(await f.text()))
    let bmp: ImageBitmap
    try { bmp = await createImageBitmap(f, { imageOrientation: 'from-image' }) } catch { throw Error(t('This image cannot be opened. Try JPG, PNG, SVG or G-code')) }
    if (Math.max(bmp.width, bmp.height) > 2400) { const k = 2400 / Math.max(bmp.width, bmp.height), b = bmp; bmp = await createImageBitmap(b, { resizeWidth: Math.round(b.width * k), resizeHeight: Math.round(b.height * k), resizeQuality: 'high' }); b.close() }
    setStyle(guessPhoto(grayOf(bmp, FULL, 300)) ? 'sketch' : 'drawing'); setOpts(PRESET); setCropOnly(FULL); setSolo(null); setLay(LAYOUT); put(null, []); setSrc({ kind: 'image', bmp, name })
  }, [put, showLines])
  /** What was drawn by hand stays at the same place of the image after cropping. */
  const setCrop = useCallback((c: Crop) => {
    if (src?.kind === 'image' && now.current.extra.length) { const a = part(src.bmp, crop, BIG), b = part(src.bmp, c, BIG); set({ extra: now.current.extra.map(l => l.map(p => [(p[0] / a.k + a.sx - b.sx) * b.k, (p[1] / a.k + a.sy - b.sy) * b.k] as Pt)) }) }
    setCropOnly(c)
  }, [src, crop, set])

  /** Only the person, without the background. Calling it again brings the whole image back. */
  const person = useCallback(async () => {
    if (src?.kind !== 'image') return
    if (solo) { setSolo(null); if (kept.current && String(crop) === String(kept.current.cut.box)) setCrop(FULL); return }
    setCutting(true)
    try {
      const c = kept.current?.of === src.bmp ? kept.current.cut : await cutPerson(src.bmp)
      kept.current = { of: src.bmp, cut: c }; setSolo(c)
      if (String(crop) === String(FULL)) setCrop(c.box)
      if (['sketch', 'drawing', 'portrait'].includes(style) && c.face) setStyle('bestmix')
    } finally { setCutting(false) }
  }, [src, solo, crop, setCrop, style])

  /** "Best mix" needs the person and the face, so it finds them by itself. If there is no person, the old style stays. */
  const pickStyle = useCallback((id: StyleId) => {
    if (id !== 'bestmix' || solo || src?.kind !== 'image') { setStyle(id); return }
    return person().then(() => { if (!kept.current?.cut.face) throw Error(t('No face found, so this is a plain Portrait. Try a photo where the face is easier to see')) ; setStyle('bestmix') })
  }, [solo, src, person])

  const stroke = useRef(false)
  const erase = useCallback((c: Pt, r: number, start: boolean) => {
    if (start) stroke.current = false
    const { lines, extra } = now.current, a = lines && rub(lines, c, r), b = rub(extra, c, r); if (a === lines && b === extra) return
    if (stroke.current) set({ lines: a, extra: b }); else { stroke.current = true; change({ lines: a, extra: b }) }
  }, [change, set])
  const eraseMm = useCallback((p: Plan, q: Pt, r: number, start: boolean) => erase(unmap(p, q), r / p.map.k, start), [erase])
  const add = useCallback((l: Line[], box?: Rect) => change({ extra: [...now.current.extra, ...l], ...(box && { box }) }), [change])
  const wipe = useCallback(() => change({ lines: now.current.lines && [], extra: [] }), [change])
  const step = useCallback((from: Snap[], to: Snap[]) => { const v = from.pop(); if (!v) return; to.push(now.current); count(); set(v) }, [set])
  const back = useCallback(() => step(undo.current, redo.current), [step]), again = useCallback(() => step(redo.current, undo.current), [step])
  return {
    src, crop, setCrop, style, setStyle: pickStyle, opts, setOpts, art, box: art.box, thumbs, busy, lay, setLay, planned, planErr, openFile, showLines, blank, erase, eraseMm, add, wipe, back, again, person, solo: !!solo, cutting, undos: steps[0], redos: steps[1], setHold,
    all: () => [...now.current.lines ?? [], ...now.current.extra], clear: () => { gray.current = null; setSrc(null); put(null, []); setThumbs({}) },
  }
}
export type Studio = ReturnType<typeof useStudio>
