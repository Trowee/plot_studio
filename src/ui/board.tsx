import { t } from '@/core/i18n'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, Circle, Eraser, FlipHorizontal2, Hand, Image as ImageIcon, Maximize, PenLine, Redo2, Slash, Square, Trash2, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { mapping, rdp, toMm, unmap, type Line, type Pt, type Rect } from '@/core/geo'
import { part } from '@/core/input'
import { cn } from '@/lib/utils'
import type { Studio } from '@/studio'
import { Range } from './bits'

type Tool = 'pen' | 'line' | 'rect' | 'circle' | 'rub' | 'hand'
const TOOLS: { id: Tool; name: string; icon: typeof PenLine }[] = [{ id: 'pen', name: 'Pen', icon: PenLine }, { id: 'line', name: 'Straight line', icon: Slash }, { id: 'rect', name: 'Rectangle', icon: Square }, { id: 'circle', name: 'Circle', icon: Circle }, { id: 'rub', name: 'Eraser', icon: Eraser }, { id: 'hand', name: 'Move paper', icon: Hand }]
const MIRROR = [1, 2, 4, 8, 12]
interface View { k: number; x: number; y: number }

/** A stroke by hand: remove the mouse jitter, then round it. */
function tidy(p: Line, e: number): Line {
  let q = rdp(p, e); if (q.length < 3) return q
  for (let i = 0; i < 2; i++) { const r: Line = [q[0]]; for (let j = 1; j < q.length; j++) { const a = q[j - 1], b = q[j]; if (j > 1) r.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25]); if (j < q.length - 1) r.push([a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]) } r.push(q[q.length - 1]); q = r }
  return q
}
function shaped(t: Tool, a: Pt, b: Pt): Line {
  let dx = b[0] - a[0], dy = b[1] - a[1]
  if (t === 'line') { const g = Math.atan2(dy, dx), s = Math.round(g / (Math.PI / 4)) * Math.PI / 4, n = Math.hypot(dx, dy); return Math.abs(g - s) < .07 ? [a, [a[0] + n * Math.cos(s), a[1] + n * Math.sin(s)]] : [a, b] }   // an almost straight line becomes straight
  if (Math.abs(Math.abs(dx) - Math.abs(dy)) < .1 * Math.max(Math.abs(dx), Math.abs(dy))) { const m = (Math.abs(dx) + Math.abs(dy)) / 2; dx = Math.sign(dx) * m; dy = Math.sign(dy) * m }
  if (t === 'rect') return [a, [a[0] + dx, a[1]], [a[0] + dx, a[1] + dy], [a[0], a[1] + dy], a]
  const rx = dx / 2, ry = dy / 2, n = Math.max(24, Math.min(180, Math.round((Math.abs(rx) + Math.abs(ry)) * 1.5))); return Array.from({ length: n + 1 }, (_, i) => [a[0] + rx + rx * Math.cos(i * 2 * Math.PI / n), a[1] + ry + ry * Math.sin(i * 2 * Math.PI / n)] as Pt)
}

/** Drawing with a mouse, finger or stylus over the whole screen. Everything is in millimeters of paper. */
export function Board({ st, box, W, H, margin, close }: { st: Studio; box: Rect; W: number; H: number; margin: number; close: () => void }) {
  const wrap = useRef<HTMLDivElement>(null), base = useRef<HTMLCanvasElement>(null), top = useRef<HTMLCanvasElement>(null), [size, setSize] = useState<Pt>([0, 0]), [view, setView] = useState<View | null>(null)
  const [tool, setTool] = useState<Tool>('pen'), [mir, setMir] = useState(1), [under, setUnder] = useState(true), [r, setR] = useState(5), bmp = st.src?.kind === 'image' ? st.src.bmp : null
  const map = useMemo(() => mapping(box, st.lay, W, H, margin), [box, st.lay, W, H, margin])
  const ptr = useRef(new Map<number, Pt>()), cur = useRef<Line>([]), draw = useRef<number | null>(null), stylus = useRef(false), v = view ?? { k: 1, x: 0, y: 0 }, vr = useRef(v); vr.current = v
  const fit = useCallback(() => { const e = wrap.current!, w = e.clientWidth, h = e.clientHeight, k = Math.max(.1, Math.min((w - 20) / W, (h - 20) / H)); setView({ k, x: (w - k * W) / 2, y: (h - k * H) / 2 }) }, [W, H])
  useEffect(() => { const o = new ResizeObserver(e => { setSize([e[0].contentRect.width, e[0].contentRect.height]); fit() }); o.observe(wrap.current!); return () => o.disconnect() }, [fit])

  const mm = (e: { clientX: number; clientY: number }): Pt => { const b = wrap.current!.getBoundingClientRect(), q = vr.current; return [(e.clientX - b.left - q.x) / q.k, H - (e.clientY - b.top - q.y) / q.k] }
  const ready = (c: HTMLCanvasElement) => { const d = Math.min(3, devicePixelRatio || 1), w = Math.round(size[0] * d), h = Math.round(size[1] * d), g = c.getContext('2d')!; if (c.width !== w || c.height !== h) { c.width = w; c.height = h } g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, size[0], size[1]); g.lineCap = g.lineJoin = 'round'; g.translate(v.x, v.y); g.scale(v.k, v.k); return g }
  const path = (g: CanvasRenderingContext2D, l: Line) => { g.moveTo(l[0][0], H - l[0][1]); for (let i = 1; i < l.length; i++) g.lineTo(l[i][0], H - l[i][1]) }
  const copies = (l: Line): Line[] => mir === 1 ? [l] : Array.from({ length: mir }, (_, i) => { const a = Math.floor(i / 2) * 4 * Math.PI / mir, c = Math.cos(a), s = Math.sin(a), f = i & 1 ? -1 : 1; return l.map(p => { const x = (p[0] - W / 2) * f, y = p[1] - H / 2; return [W / 2 + x * c - y * s, H / 2 + x * s + y * c] as Pt }) })

  useEffect(() => {
    if (!view || !size[0]) return; const g = ready(base.current!)
    g.fillStyle = '#fff'; g.shadowColor = 'rgba(15,20,40,.18)'; g.shadowBlur = 18; g.fillRect(0, 0, W, H); g.shadowColor = 'transparent'
    g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip()
    if (bmp && under) { const p = part(bmp, st.crop, 900), o = toMm(map, [0, 0]), a = toMm(map, [1, 0]), b = toMm(map, [0, 1]); g.save(); g.globalAlpha = .38; g.transform(a[0] - o[0], o[1] - a[1], b[0] - o[0], o[1] - b[1], o[0], H - o[1]); g.drawImage(bmp, p.sx, p.sy, p.sw, p.sh, 0, 0, p.w, p.h); g.restore() }
    g.strokeStyle = '#dfe3ec'; g.lineWidth = 1 / v.k; g.setLineDash([4 / v.k, 4 / v.k]); g.strokeRect(margin, margin, W - 2 * margin, H - 2 * margin)
    if (mir > 1) { g.strokeStyle = '#a5b4fc'; g.beginPath(); for (let i = 0; i < mir / 2; i++) { const a = Math.PI / 2 + i * 2 * Math.PI / mir, x = Math.cos(a) * (W + H), y = Math.sin(a) * (W + H); g.moveTo(W / 2 - x, H / 2 + y); g.lineTo(W / 2 + x, H / 2 - y) } g.stroke() }
    g.setLineDash([]); g.strokeStyle = '#1b2440'; g.lineWidth = Math.max(.45, .9 / v.k); g.beginPath()
    for (const l of st.all()) if (l.length > 1) path(g, l.map(p => toMm(map, p))); g.stroke(); g.restore()
  }, [st.art, view, size, map, bmp, under, mir, W, H, margin, st.crop])                                            // eslint-disable-line react-hooks/exhaustive-deps
  const live = (at?: Pt) => {
    if (!top.current || !size[0]) return; const g = ready(top.current)
    if (tool === 'rub') { if (at) { g.strokeStyle = '#e11d48'; g.lineWidth = 1.5 / v.k; g.beginPath(); g.arc(at[0], H - at[1], r, 0, 7); g.stroke() } return }
    if (!cur.current.length) return
    g.strokeStyle = '#1b2440'; g.lineWidth = Math.max(.45, .9 / v.k); g.beginPath(); const l = tool === 'pen' ? cur.current : shaped(tool, cur.current[0], cur.current[cur.current.length - 1]); for (const c of copies(l)) path(g, c); g.stroke()
  }
  useEffect(() => { live() }, [view, size, tool])                                                                  // eslint-disable-line react-hooks/exhaustive-deps

  const rubAt = (p: Pt, start: boolean) => copies([p]).forEach((c, i) => st.erase(unmap({ map }, c[0]), r / map.k, start && !i))
  const zoom = (f: number, cx: number, cy: number) => setView(q => { if (!q) return q; const k = Math.min(60, Math.max(.3, q.k * f)); return { k, x: cx - (cx - q.x) * k / q.k, y: cy - (cy - q.y) * k / q.k } })
  const wheel = useRef<(e: WheelEvent) => void>(() => {}); wheel.current = e => { e.preventDefault(); const b = wrap.current!.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * .0015), e.clientX - b.left, e.clientY - b.top) }
  useEffect(() => { const e = wrap.current!, f = (x: WheelEvent) => wheel.current(x); e.addEventListener('wheel', f, { passive: false }); return () => e.removeEventListener('wheel', f) }, [])

  const down = (e: React.PointerEvent) => {
    if (e.pointerType === 'pen') stylus.current = true
    e.currentTarget.setPointerCapture(e.pointerId); ptr.current.set(e.pointerId, [e.clientX, e.clientY])
    if (ptr.current.size > 1 || tool === 'hand' || e.button === 1 || (stylus.current && e.pointerType === 'touch')) { draw.current = null; cur.current = []; live(); return }        // second finger: move and zoom instead of drawing; with a stylus the palm does not draw
    if (e.button) return
    draw.current = e.pointerId; const p = mm(e); cur.current = [p]; if (tool === 'rub') { rubAt(p, true); live(p) }
  }
  const move = (e: React.PointerEvent) => {
    const o = ptr.current.get(e.pointerId); if (!o) { if (tool === 'rub') live(mm(e)); return }
    if (draw.current === e.pointerId) {
      const ev = e.nativeEvent.getCoalescedEvents?.() ?? [], P = (ev.length ? ev : [e.nativeEvent]).map(mm)
      for (const p of P) { const q = cur.current[cur.current.length - 1]; if (tool === 'rub') { const n = Math.max(1, Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / (r * .7))); for (let i = 1; i <= n; i++) rubAt([q[0] + (p[0] - q[0]) * i / n, q[1] + (p[1] - q[1]) * i / n], false) } if (Math.hypot(p[0] - q[0], p[1] - q[1]) * v.k > .6) cur.current.push(p) }
      ptr.current.set(e.pointerId, [e.clientX, e.clientY]); live(P[P.length - 1]); return
    }
    if (draw.current !== null) return
    const two = [...ptr.current].find(([id]) => id !== e.pointerId)?.[1], b = wrap.current!.getBoundingClientRect(), dx = e.clientX - o[0], dy = e.clientY - o[1]
    if (two) { const a = Math.hypot(o[0] - two[0], o[1] - two[1]), c = Math.hypot(e.clientX - two[0], e.clientY - two[1]); setView(q => q && { ...q, x: q.x + dx / 2, y: q.y + dy / 2 }); if (a > 10) zoom(c / a, (e.clientX + two[0]) / 2 - b.left, (e.clientY + two[1]) / 2 - b.top) } else setView(q => q && { ...q, x: q.x + dx, y: q.y + dy })
    ptr.current.set(e.pointerId, [e.clientX, e.clientY])
  }
  const up = (e: React.PointerEvent) => {
    ptr.current.delete(e.pointerId); if (draw.current !== e.pointerId) return
    draw.current = null; const p = cur.current; cur.current = []; live(); if (e.type === 'pointercancel' || tool === 'rub') return
    const a = p[0], b = p[p.length - 1], tap = p.every(q => Math.hypot(q[0] - a[0], q[1] - a[1]) < .5)
    if (tap && tool !== 'pen') return
    const l = tap ? Array.from({ length: 9 }, (_, i) => [a[0] + .35 * Math.cos(i * Math.PI / 4), a[1] + .35 * Math.sin(i * Math.PI / 4)] as Pt) : tool === 'pen' ? tidy(p, .8 / v.k) : shaped(tool, a, b)        // a tap leaves a dot
    st.add(copies(l).map(c => c.map(q => unmap({ map }, q))))
  }
  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  keys.current = e => { const z = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(); if (z && k === 'z') { e.preventDefault(); if (e.shiftKey) st.again(); else st.back() } else if (z && k === 'y') { e.preventDefault(); st.again() } else if (k === 'escape') close() }
  useEffect(() => { const f = (e: KeyboardEvent) => keys.current(e); addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [])

  return (
    <div role="dialog" aria-label={t('Drawing by hand')} className="fixed inset-0 z-40 flex flex-col bg-background pt-[var(--safe-area-inset-top,env(safe-area-inset-top,0px))] pb-[var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px))]">
      <div className="flex h-14 shrink-0 items-center gap-1 border-b px-2">
        <Button variant="ghost" size="icon" aria-label={t('Undo')} title={t('Undo')} disabled={!st.undos} onClick={st.back}><Undo2 /></Button>
        <Button variant="ghost" size="icon" aria-label={t('Redo')} title={t('Redo')} disabled={!st.redos} onClick={st.again}><Redo2 /></Button>
        <Button variant="ghost" size="icon" aria-label={t('Clear all')} title={t('Clear all')} disabled={!st.all().length} onClick={st.wipe}><Trash2 /></Button>
        <Button variant="ghost" size="icon" aria-label={t('Fit paper')} title={t('Fit paper')} onClick={fit}><Maximize /></Button>
        {bmp && <Button variant={under ? 'secondary' : 'ghost'} size="icon" aria-label={t('Image underneath')} title={t('Image underneath')} aria-pressed={under} onClick={() => setUnder(!under)}><ImageIcon /></Button>}
        <span className="flex-1" />
        <Button data-slot="dialog-close" onClick={close}><Check />{t('Done')}</Button>
      </div>
      <div ref={wrap} className={cn('relative min-h-0 flex-1 touch-none overflow-hidden bg-muted select-none', tool === 'hand' ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair')} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => { if (tool === 'rub' && draw.current === null) live() }} onContextMenu={e => e.preventDefault()}>
        <canvas ref={base} className="absolute inset-0 size-full" /><canvas ref={top} aria-label={t('Drawing canvas')} className="absolute inset-0 size-full" />
      </div>
      <div className="grid shrink-0 gap-2 border-t p-2">
        {tool === 'rub' && <div className="mx-auto w-full max-w-md px-2"><Range label={t('Eraser size')} value={r} min={1} max={30} show={x => x + ' mm'} onChange={setR} /></div>}
        <div className="flex items-center justify-center gap-1">
          <div role="radiogroup" aria-label={t('Tool')} className="flex gap-1">{TOOLS.map(({ id, name, icon: I }) => <Button key={id} role="radio" aria-checked={tool === id} aria-label={t(name)} title={t(name)} variant={tool === id ? 'default' : 'ghost'} size="icon" onClick={() => setTool(id)}><I /></Button>)}</div>
          <Button variant={mir > 1 ? 'secondary' : 'ghost'} aria-label={mir > 1 ? t('Mirror, {0} times', mir) : t('Mirror off')} title={t('Mirror')} className="px-2.5 tabular-nums" onClick={() => setMir(MIRROR[(MIRROR.indexOf(mir) + 1) % MIRROR.length])}><FlipHorizontal2 />{mir > 1 && mir + '×'}</Button>
        </div>
      </div>
    </div>
  )
}
