import { t } from '@/core/i18n'
import { useEffect, useRef, useState } from 'react'
import { bbox, type Layout, type Line, type Pt, type Rect } from '@/core/geo'
import { cn } from '@/lib/utils'
import type { Planned } from '@/studio'

const INK = '#1b2440', GHOST = '#c3c8d4'
function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null), [z, set] = useState<Pt>([0, 0])
  useEffect(() => { const o = new ResizeObserver(e => set([e[0].contentRect.width, e[0].contentRect.height])); o.observe(ref.current!); return () => o.disconnect() }, [])
  return [ref, z] as const
}
interface P { planned: Planned | null; lay: Layout; W: number; H: number; margin: number; square: Rect | null; done: number | null; mode: 'move' | 'rub' | 'view'; brush: number; onLay: (l: Layout) => void; onRub: (p: Pt, r: number, start: boolean) => void }

export function Preview({ planned, lay, W, H, margin, square, done, mode, brush, onLay, onRub }: P) {
  const [box, [bw, bh]] = useSize<HTMLDivElement>(), cv = useRef<HTMLCanvasElement>(null), ptr = useRef(new Map<number, Pt>()), rubs = useRef<Pt[]>([]), [tick, redraw] = useState(0), [hover, setHover] = useState<Pt | null>(null)
  const pad = 14, k = Math.max(.1, Math.min((bw - 2 * pad) / W, (bh - 2 * pad) / H)), ox = (bw - k * W) / 2, oy = (bh - k * H) / 2
  useEffect(() => { rubs.current = [] }, [planned])
  useEffect(() => {
    const c = cv.current!; if (!bw || !bh) return
    const dpr = Math.min(3, devicePixelRatio || 1); c.width = bw * dpr; c.height = bh * dpr
    const g = c.getContext('2d')!; g.scale(dpr, dpr); g.lineCap = g.lineJoin = 'round'
    g.shadowColor = 'rgba(15,20,40,.18)'; g.shadowBlur = 18; g.shadowOffsetY = 4; g.fillStyle = '#fff'; g.fillRect(ox, oy, k * W, k * H); g.shadowColor = 'transparent'
    g.save(); g.beginPath(); g.rect(ox, oy, k * W, k * H); g.clip(); g.translate(ox, oy + k * H); g.scale(k, -k)
    if (done === null) { g.strokeStyle = '#dfe3ec'; g.lineWidth = 1 / k; g.setLineDash([4 / k, 4 / k]); g.strokeRect(margin, margin, W - 2 * margin, H - 2 * margin); g.setLineDash([]) }
    if (square) { g.strokeStyle = '#e0a100'; g.lineWidth = 1.2 / k; g.strokeRect(square[0], square[1], square[2] - square[0], square[3] - square[1]) }
    if (planned) {
      const a = planned.lay, turn = ((lay.rot - a.rot) % 360 + 360) % 360, z = lay.scale / a.scale
      g.save()
      if (z !== 1 || turn || lay.x !== a.x || lay.y !== a.y) { g.translate(W / 2 + lay.x, H / 2 + lay.y); g.rotate(-turn * Math.PI / 180); g.scale(z, z); g.translate(-W / 2 - a.x, -H / 2 - a.y) }
      const L = planned.plan.lines, path = (from: number, to: number, col: string) => { g.strokeStyle = col; g.lineWidth = Math.max(.35, .9 / k) / z; g.beginPath(); for (let i = from; i < to; i++) { const l = L[i]; g.moveTo(l[0][0], l[0][1]); for (let j = 1; j < l.length; j++) g.lineTo(l[j][0], l[j][1]) } g.stroke() }
      if (done === null) path(0, L.length, INK); else { path(done, L.length, GHOST); path(0, done, INK) }
      g.restore()
    }
    if (rubs.current.length) { g.fillStyle = '#fff'; for (const p of rubs.current) { g.beginPath(); g.arc(p[0], p[1], brush, 0, 7); g.fill() } }
    if (mode === 'rub' && hover) { g.strokeStyle = '#e11d48'; g.lineWidth = 1.5 / k; g.beginPath(); g.arc(hover[0], hover[1], brush, 0, 7); g.stroke() }
    g.restore()
  }, [planned, lay, W, H, margin, square?.join(), done, bw, bh, tick, mode, hover, brush])                       // eslint-disable-line react-hooks/exhaustive-deps

  const at = (e: { clientX: number; clientY: number }): Pt => { const r = cv.current!.getBoundingClientRect(); return [(e.clientX - r.left - ox) / k, H - (e.clientY - r.top - oy) / k] }
  const lim = (l: Layout): Layout => ({ rot: l.rot, scale: Math.min(3, Math.max(.05, l.scale)), x: Math.min(W * .9, Math.max(-W * .9, l.x)), y: Math.min(H * .9, Math.max(-H * .9, l.y)) })
  const cur = useRef(lay); cur.current = lay
  const wheel = useRef<(e: WheelEvent) => void>(() => {})
  wheel.current = e => { if (mode !== 'move' || !planned) return; e.preventDefault(); onLay(lim({ ...lay, scale: lay.scale * Math.exp(-e.deltaY * .0012) })) }
  useEffect(() => { const c = cv.current!, f = (e: WheelEvent) => wheel.current(e); c.addEventListener('wheel', f, { passive: false }); return () => c.removeEventListener('wheel', f) }, [])
  const move = (e: React.PointerEvent) => {
    const p = at(e); if (mode === 'rub') setHover(p)
    const old = ptr.current.get(e.pointerId); if (!old) return
    if (mode === 'rub') { const n = Math.max(1, Math.ceil(Math.hypot(p[0] - old[0], p[1] - old[1]) / (brush * .7))); for (let i = 1; i <= n; i++) { const q: Pt = [old[0] + (p[0] - old[0]) * i / n, old[1] + (p[1] - old[1]) * i / n]; rubs.current.push(q); onRub(q, brush, false) } ptr.current.set(e.pointerId, p); redraw(v => v + 1); return }
    const l = { ...cur.current }, two = [...ptr.current].find(([id]) => id !== e.pointerId)
    if (two) { const q = two[1], d0 = Math.hypot(old[0] - q[0], old[1] - q[1]), d1 = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d0 > 2) l.scale *= d1 / d0; l.x += (p[0] - old[0]) / 2; l.y += (p[1] - old[1]) / 2 } else { l.x += p[0] - old[0]; l.y += p[1] - old[1] }
    ptr.current.set(e.pointerId, p); cur.current = lim(l); onLay(cur.current)
  }
  return (
    <div ref={box} className="relative size-full overflow-hidden">
      <canvas ref={cv} aria-label={t('Preview on paper')} role="img" className={cn('absolute inset-0 size-full', mode === 'move' && planned && 'cursor-grab touch-none active:cursor-grabbing', mode === 'rub' && 'cursor-crosshair touch-none')}
        onPointerDown={e => { if (mode === 'view' || !planned) return; e.currentTarget.setPointerCapture(e.pointerId); const p = at(e); ptr.current.set(e.pointerId, p); if (mode === 'rub') { rubs.current.push(p); onRub(p, brush, true); redraw(v => v + 1) } }}
        onPointerMove={move} onPointerUp={e => ptr.current.delete(e.pointerId)} onPointerCancel={e => ptr.current.delete(e.pointerId)} onPointerLeave={() => setHover(null)} />
    </div>
  )
}

export function Thumb({ lines, wide }: { lines?: Line[]; wide?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current!, W = wide ? 640 : 260, H = 260; c.width = W; c.height = H; const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); if (!lines?.length) return
    const [a, b, x, y] = bbox(lines), k = Math.min((W - 20) / Math.max(x - a, 1), (H - 20) / Math.max(y - b, 1)); g.translate((W - k * (x - a)) / 2, (H - k * (y - b)) / 2); g.scale(k, k); g.translate(-a, -b); g.strokeStyle = INK; g.lineWidth = (wide ? 1.6 : .8) / k; g.lineCap = g.lineJoin = 'round'; g.beginPath()
    for (const l of lines) { g.moveTo(l[0][0], l[0][1]); for (const p of l) g.lineTo(p[0], p[1]) } g.stroke()
  }, [lines, wide])
  return <canvas ref={ref} aria-hidden className={cn('w-full rounded-md bg-white', wide ? 'aspect-[32/13]' : 'aspect-square', !lines && 'animate-pulse opacity-60')} />
}
