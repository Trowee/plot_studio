import { t } from './i18n'
export type Pt = [number, number]
export type Line = Pt[]
export type Rect = [number, number, number, number]

/** An error that should be shown to the user. */
export class Stop extends Error {}

export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])
export const lineLen = (l: Line) => { let s = 0; for (let i = 1; i < l.length; i++) s += dist(l[i - 1], l[i]); return s }

/** Liang-Barsky: [t0, t1] of the segment inside the rectangle, or null. */
function clipRect(a: Pt, b: Pt, r: Rect): Pt | null {
  let t0 = 0, t1 = 1
  const dx = b[0] - a[0], dy = b[1] - a[1]
  for (const [p, q] of [[-dx, a[0] - r[0]], [dx, r[2] - a[0]], [-dy, a[1] - r[1]], [dy, r[3] - a[1]]]) {
    if (Math.abs(p) < 1e-12) { if (q < 0) return null; continue }
    const t = q / p
    if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t)
    if (t0 > t1) return null
  }
  return [t0, t1]
}

/** Clips a line to the drawing area and goes around the hole (the pen square). */
export function clipLine(line: Line, area: Rect, hole: Rect | null): Line[] {
  const out: Line[] = []
  let cur: Line = []
  const flush = () => { if (cur.length > 1) out.push(cur); cur = [] }
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], t = clipRect(a, b, area)
    if (!t) { flush(); continue }
    let parts: Pt[] = [t]
    const h = hole && clipRect(a, b, hole)
    if (h && h[1] - h[0] > 1e-9) parts = [[t[0], Math.min(t[1], h[0])], [Math.max(t[0], h[1]), t[1]]]
    for (const [u, v] of parts) {
      if (v - u <= 1e-9) continue
      const at = (k: number): Pt => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]
      const p = at(u)
      if (!cur.length || dist(cur[cur.length - 1], p) > 1e-6) { flush(); cur.push(p) }
      cur.push(at(v))
    }
  }
  flush()
  return out
}

/** Ramer-Douglas-Peucker: drops points that do not change the shape. */
export function rdp(p: Line, e: number): Line {
  if (p.length < 3) return p
  const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1
  const st: Pt[] = [[0, p.length - 1]]
  while (st.length) {
    const [i, j] = st.pop()!, a = p[i], b = p[j], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy)
    let m = e, k = -1
    for (let n = i + 1; n < j; n++) {
      const d = L > 1e-9 ? Math.abs(dx * (p[n][1] - a[1]) - dy * (p[n][0] - a[0])) / L : dist(p[n], a)
      if (d > m) { m = d; k = n }
    }
    if (k > 0) { keep[k] = 1; st.push([i, k], [k, j]) }
  }
  return p.filter((_, i) => keep[i])
}

/** Order with little travel: always the nearest next end; ends that touch are joined. */
export function order(lines: Line[], start: Pt): Line[] {
  const C = 10, grid = new Map<string, Set<number>>()
  const key = (x: number, y: number) => x + ',' + y
  const cell = (p: Pt) => key(Math.floor(p[0] / C), Math.floor(p[1] / C))
  const end = (n: number) => { const l = lines[n >> 1]; return n & 1 ? l[l.length - 1] : l[0] }
  lines.forEach((_, i) => { for (const n of [2 * i, 2 * i + 1]) { const c = cell(end(n)); if (!grid.has(c)) grid.set(c, new Set()); grid.get(c)!.add(n) } })
  const out: Line[] = []
  let pos = start
  for (let left = lines.length; left; left--) {
    const cx = Math.floor(pos[0] / C), cy = Math.floor(pos[1] / C)
    let best = -1, bd = Infinity
    for (let r = 0; best < 0 || bd > (r - 1) * C; r++) {
      const look = (x: number, y: number) => { for (const n of grid.get(key(x, y)) ?? []) { const d = dist(pos, end(n)); if (d < bd || (d === bd && n < best)) { bd = d; best = n } } }
      for (let x = cx - r; x <= cx + r; x++) {
        if (Math.abs(x - cx) === r) for (let y = cy - r; y <= cy + r; y++) look(x, y)
        else { look(x, cy - r); look(x, cy + r) }
      }
    }
    const i = best >> 1
    for (const n of [2 * i, 2 * i + 1]) grid.get(cell(end(n)))!.delete(n)
    const l = best & 1 ? lines[i].slice().reverse() : lines[i]
    if (out.length && bd < .25) { const o = out[out.length - 1]; for (let k = bd < .01 ? 1 : 0; k < l.length; k++) o.push(l[k]) }
    else out.push(l.slice())
    pos = l[l.length - 1]
  }
  return out
}

export interface Layout { rot: number; scale: number; x: number; y: number }
export const LAYOUT: Layout = { rot: 0, scale: 1, x: 0, y: 0 }
export interface PlanOpts { paper: Rect; margin: number; hole: Rect | null; start: Pt; draw: number; travel: number; accel: number; lift: number; box?: Rect | null }
export interface Map2 { k: number; ox: number; oy: number; rot: number }
export interface Plan { map: Map2; id: string; lines: Line[]; ink: number; sec: number; w: number; h: number; size: Pt; paper: Rect }

/** Duration: acceleration, slowing down in corners, travel and pen lifts. */
export function estimate(lines: Line[], o: Pick<PlanOpts, 'draw' | 'travel' | 'accel' | 'lift'>) {
  const zt = 2 * (o.lift / 10 + .1)
  let t = 0
  lines.forEach((l, i) => {
    t += o.draw / o.accel + zt
    if (i) { const p = lines[i - 1], d = dist(p[p.length - 1], l[0]); t += Math.min(d / o.travel + o.travel / o.accel, 2 * Math.sqrt(d / o.accel)) }
    for (let k = 1; k < l.length; k++) {
      t += dist(l[k - 1], l[k]) / o.draw
      if (k > 1) {
        const a = l[k - 2], b = l[k - 1], c = l[k], u = dist(a, b) * dist(b, c)
        if (u > 1e-9) t += o.draw / o.accel * (1 - ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / u) / 2
      }
    }
  })
  return Math.round(t)
}

const turned = (rot: number, x: number, y: number): Pt => rot === 90 ? [-y, -x] : rot === 180 ? [-x, y] : rot === 270 ? [y, x] : [x, -y]
/** How the box of a drawing (y down) fits a W x H paper with margin m. */
export function mapping(box: Rect, lay: Layout, W: number, H: number, m: number): Map2 {
  const rot = ((lay.rot % 360) + 360) % 360, a = turned(rot, box[0], box[1]), b = turned(rot, box[2], box[3]), w = Math.abs(a[0] - b[0]), h = Math.abs(a[1] - b[1])
  const k = Math.min((W - 2 * m) / Math.max(w, 1e-6), (H - 2 * m) / Math.max(h, 1e-6)) * Math.max(.05, Math.min(3, lay.scale))
  return { k, rot, ox: W / 2 + lay.x - k * (a[0] + b[0]) / 2, oy: H / 2 + lay.y - k * (a[1] + b[1]) / 2 }
}
/** Point of the drawing -> mm on paper. */
export const toMm = (m: Map2, p: Pt): Pt => { const q = turned(m.rot, p[0], p[1]); return [m.ox + m.k * q[0], m.oy + m.k * q[1]] }

/** Lines in their own units (y down) -> lines on paper in mm (0,0 is the bottom left corner). */
export function makePlan(lines: Line[], lay: Layout, o: PlanOpts): Plan {
  const W = o.paper[2] - o.paper[0], H = o.paper[3] - o.paper[1], m = o.margin
  let n = 0
  const clean = lines.filter(l => l.length > 1)
  for (const l of clean) for (const p of l) { if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) throw new Stop(t('The drawing contains invalid numbers')); n++ }
  if (!clean.length) throw new Stop(t('The drawing has no lines'))
  if (n > 600000) throw new Stop(t('The drawing is too big. Reduce the detail'))
  if (W - 2 * m < 10 || H - 2 * m < 10) throw new Stop(t('The margin is too big for this paper'))
  const b = o.box ?? bbox(clean), map = mapping(b, lay, W, H, m), { k } = map, side = map.rot % 180 ? [b[3] - b[1], b[2] - b[0]] : [b[2] - b[0], b[3] - b[1]]        // fixed box: erasing a part does not change the size of the rest
  const out: Line[] = []
  for (const l of clean) for (const c of clipLine(l.map(p => toMm(map, p)), [m, m, W - m, H - m], o.hole)) {
    const r = rdp(c, .04)
    if (lineLen(r) >= .3) out.push(r)
  }
  if (!out.length) throw new Stop(t('The whole drawing is off the paper'))
  if (out.length > 20000) throw new Stop(t('Too many lines ({0}). Reduce the detail', out.length))
  const fin = order(out, o.start).map(l => l.map(p => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100] as Pt))
  return { map, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), lines: fin, ink: Math.round(fin.reduce((s, l) => s + lineLen(l), 0)), sec: estimate(fin, o), w: W, h: H, size: [Math.round(k * side[0]), Math.round(k * side[1])], paper: [...o.paper] }
}

/** Point on paper (mm) -> point in the original drawing. */
export function unmap(p: { map: Map2 }, q: Pt): Pt {
  const { k, ox, oy, rot } = p.map, u = (q[0] - ox) / k, v = (q[1] - oy) / k
  return rot === 90 ? [-v, -u] : rot === 180 ? [-u, v] : rot === 270 ? [v, u] : [u, -v]
}
export function bbox(lines: Line[]): Rect {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity
  for (const l of lines) for (const [x, y] of l) { a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y) }
  return [a, b, c, d]
}
/** Eraser: removes everything in the circle and cuts lines that cross it at the edge. */
export function rub(lines: Line[], c: Pt, r: number): Line[] {
  const out: Line[] = []; let hit = false
  for (const l of lines) {
    if (!l.some((p, i) => i ? near(l[i - 1], p, c) < r : dist(p, c) < r)) { out.push(l); continue }
    hit = true; let cur: Line = []
    const end = () => { if (cur.length > 1) out.push(cur); cur = [] }
    for (let i = 0; i < l.length; i++) {
      if (i) {
        const a = l[i - 1], b = l[i], dx = b[0] - a[0], dy = b[1] - a[1], fx = a[0] - c[0], fy = a[1] - c[1], A = dx * dx + dy * dy, B = 2 * (fx * dx + fy * dy), D = B * B - 4 * A * (fx * fx + fy * fy - r * r)
        if (A > 0 && D > 0) for (const s of [-1, 1]) {
          const t = (-B + s * Math.sqrt(D)) / (2 * A); if (t <= 0 || t >= 1) continue
          const p: Pt = [a[0] + dx * t, a[1] + dy * t]
          if (s < 0) { cur.push(p); end() } else cur = [p]
        }
      }
      if (dist(l[i], c) >= r) cur.push(l[i]); else end()
    }
    end()
  }
  return hit ? out : lines
}
function near(a: Pt, b: Pt, c: Pt) { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(a[0] + dx * t - c[0], a[1] + dy * t - c[1]) }
