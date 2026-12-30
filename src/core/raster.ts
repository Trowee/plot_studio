import type { Line, Pt } from './geo'

/** mask is the cut-out person 0..1 and face the 478 face points in pixels; they exist only when the person is cut out. */
export interface Gray { w: number; h: number; d: Float32Array; mask?: Float32Array; face?: Pt[] }           // 0 black, 255 white
export type Frame = 'none' | 'single' | 'double' | 'oval'
export interface ArtOpts {
  detail: number; dark: number; clean: number; fade: number; invert: boolean
  light: number; contrast: number; soft: number; size: number; angle: number; edge: number; wob: number; frame: Frame; seed: number; word: string
}
export const PRESET: ArtOpts = { detail: 55, dark: 50, clean: 35, fade: 0, invert: false, light: 50, contrast: 50, soft: 0, size: 50, angle: 0, edge: 0, wob: 0, frame: 'none', seed: 1, word: '' }
/** Slider 0..100 to a factor of 0.5..2 */
export const times = (v: number) => 2 ** ((v - 50) / 50)
export const rad = (deg: number) => deg * Math.PI / 180
export function rng(seed: number) { let s = (seed * 7919 + 12345) % 2147483646 + 1; return () => (s = s * 48271 % 2147483647) / 2147483647 }

// ---------------------------------------------------------------- image
export function box(g: Float32Array, w: number, h: number, r: number) {
  r = Math.round(r)
  if (r < 1) return g
  const t = new Float32Array(w * h), o = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    let s = 0, n = 0; const k = y * w
    for (let x = 0; x < Math.min(r, w); x++) { s += g[k + x]; n++ }
    for (let x = 0; x < w; x++) { if (x + r < w) { s += g[k + x + r]; n++ } if (x - r - 1 >= 0) { s -= g[k + x - r - 1]; n-- } t[k + x] = s / n }
  }
  const s = new Float64Array(w); let n = 0
  for (let y = 0; y < Math.min(r, h); y++) { for (let x = 0; x < w; x++) s[x] += t[y * w + x]; n++ }
  for (let y = 0; y < h; y++) {
    if (y + r < h) { for (let x = 0; x < w; x++) s[x] += t[(y + r) * w + x]; n++ }
    if (y - r - 1 >= 0) { for (let x = 0; x < w; x++) s[x] -= t[(y - r - 1) * w + x]; n-- }
    for (let x = 0; x < w; x++) o[y * w + x] = s[x] / n
  }
  return o
}
export const blur = (g: Float32Array, w: number, h: number, sig: number) => { if (sig < .3) return g; const r = Math.max(1, Math.round(sig * .9)); return box(box(g, w, h, r), w, h, r) }

/** Darkness 0..1: stretched contrast, stronger local differences, optionally faded edges. */
export function darkness(im: Gray, o: ArtOpts, local = .55) {
  const { w, h } = im, n = w * h, d = new Float32Array(n), sm = Float32Array.from({ length: Math.ceil(n / 5) }, (_, i) => im.d[i * 5]).sort()
  const lo = sm[Math.floor(sm.length * .015)], hi = sm[Math.floor(sm.length * .97)], k = 1 / Math.max(20, hi - lo)
  for (let i = 0; i < n; i++) { const v = Math.min(1, Math.max(0, (im.d[i] - lo) * k)); d[i] = o.invert ? v : 1 - v }
  const wide = box(box(d, w, h, Math.max(w, h) / 9), w, h, Math.max(w, h) / 9), gam = 2 ** ((50 - o.dark) / 32)
  for (let i = 0; i < n; i++) d[i] = Math.min(1, Math.max(0, d[i] + (d[i] - wide[i]) * local)) ** gam
  return fade(d, w, h, o.fade)
}
/** Tones for styles that paint with shading: the face stays readable next to dark clothes. */
export function tones(im: Gray, o: ArtOpts) { const d = darkness(im, { ...o, fade: 0 }, 1); for (let i = 0; i < d.length; i++) d[i] = Math.max(0, d[i] - .06) * 1.06 * (1 - .22 * d[i]); return fade(d, im.w, im.h, o.fade) }
export function fade(d: Float32Array, w: number, h: number, f: number) {
  if (f <= 0) return d
  const e = 1.35 - f / 100 * .75
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const r = Math.hypot((x / w - .5) * 2, (y / h - .5) * 2), t = Math.min(1, Math.max(0, (e - r) / .3)); d[y * w + x] *= t * t * (3 - 2 * t) }
  return d
}

// ---------------------------------------------------------------- from black and white to lines
export function thin(m: Uint8Array, w: number, h: number) {
  let on: number[] = []
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!x || !y || x === w - 1 || y === h - 1) m[i] = 0; else if (m[i]) on.push(i) }
  for (let ch = true; ch;) {
    ch = false
    for (let ph = 0; ph < 2; ph++) {
      const del: number[] = []
      for (const i of on) {
        const a = m[i - w], b = m[i - w + 1], c = m[i + 1], d = m[i + w + 1], e = m[i + w], f = m[i + w - 1], g = m[i - 1], k = m[i - w - 1], n = a + b + c + d + e + f + g + k
        if (n < 2 || n > 6) continue
        const t = +(!a && !!b) + +(!b && !!c) + +(!c && !!d) + +(!d && !!e) + +(!e && !!f) + +(!f && !!g) + +(!g && !!k) + +(!k && !!a)
        if (t !== 1 || (ph ? (a && c && g) || (a && e && g) : (a && c && e) || (c && e && g))) continue
        del.push(i)
      }
      if (del.length) { ch = true; for (const i of del) m[i] = 0; on = on.filter(i => m[i]) }
    }
  }
  return on
}
export interface Seg { p: number[]; dead?: boolean }
/** Skeleton -> lines. At crossings it joins the parts that go straight on, so a stroke stays whole. */
export function trace(m: Uint8Array, w: number, h: number, minLen: number, smooth = 3): Line[] {
  const on = thin(m, w, h)
  const nb = (i: number) => {
    const r: number[] = [], a = m[i - w], c = m[i + 1], e = m[i + w], g = m[i - 1]
    if (a) r.push(i - w); if (c) r.push(i + 1); if (e) r.push(i + w); if (g) r.push(i - 1)
    if (m[i - w + 1] && !a && !c) r.push(i - w + 1); if (m[i + w + 1] && !e && !c) r.push(i + w + 1)
    if (m[i + w - 1] && !e && !g) r.push(i + w - 1); if (m[i - w - 1] && !a && !g) r.push(i - w - 1)
    return r
  }
  const deg = new Uint8Array(w * h); for (const i of on) deg[i] = nb(i).length
  const seen = new Uint8Array(w * h), done = new Set<string>(), segs: Seg[] = []
  const walk = (a: number, b: number) => {
    const p = [a, b]; let prev = a, cur = b
    while (deg[cur] === 2 && !seen[cur]) { seen[cur] = 1; const n = nb(cur).find(j => j !== prev); if (n === undefined) break; prev = cur; cur = n; p.push(cur) }
    return p
  }
  for (const i of on) if (deg[i] !== 2) for (const j of nb(i)) {
    if (seen[j] || done.has(j + ',' + i)) continue
    const p = walk(i, j), e = p[p.length - 1]
    if (p.length === 2) done.add(i + ',' + j)
    if (!((deg[i] === 1 || deg[e] === 1) && (deg[i] > 2 || deg[e] > 2) && p.length < Math.min(minLen, 8))) segs.push({ p })
  }
  for (const i of on) if (deg[i] === 2 && !seen[i]) { seen[i] = 1; segs.push({ p: walk(i, nb(i)[0]) }) }
  const at = new Map<number, Seg[]>(), add = (n: number, s: Seg) => { at.has(n) ? at.get(n)!.push(s) : at.set(n, [s]) }
  for (const s of segs) { const e = s.p[s.p.length - 1]; add(s.p[0], s); if (e !== s.p[0]) add(e, s) }
  const dir = (s: Seg, n: number): Pt => { const p = s.p, k = Math.min(7, p.length - 1), a = p[0] === n ? p[k] : p[p.length - 1 - k], x = a % w - n % w, y = Math.floor(a / w) - Math.floor(n / w), l = Math.hypot(x, y) || 1; return [x / l, y / l] }
  for (const [n, L] of at) for (;;) {
    let best = -.6, A: Seg | undefined, B: Seg | undefined
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { if (L[i] === L[j]) continue; const a = dir(L[i], n), b = dir(L[j], n), d = a[0] * b[0] + a[1] * b[1]; if (d < best) { best = d; A = L[i]; B = L[j] } }
    if (!A || !B) break
    const pa = A.p[A.p.length - 1] === n ? A.p : A.p.slice().reverse(), pb = B.p[0] === n ? B.p : B.p.slice().reverse()
    A.p = pa.concat(pb.slice(1)); B.dead = true; L.splice(L.indexOf(A), 1); L.splice(L.indexOf(B), 1)
    const e = at.get(pb[pb.length - 1]); if (e) { const k = e.indexOf(B); if (k >= 0) e[k] = A }
  }
  return segs.filter(s => !s.dead && s.p.length >= minLen).map(s => soften(s.p.map(i => [i % w, Math.floor(i / w)] as Pt), smooth))
}
export function soften(p: Line, n: number): Line {
  const ring = p.length > 8 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 1.5, N = p.length
  for (let k = 0; k < n; k++) p = p.map((a, i) => {
    if (!ring && (i === 0 || i === N - 1)) return a
    const b = p[i ? i - 1 : N - 2], c = p[i < N - 1 ? i + 1 : 1]
    return [(b[0] + 2 * a[0] + c[0]) / 4, (b[1] + 2 * a[1] + c[1]) / 4] as Pt
  })
  return p
}

/** Direction along the edges at each point (structure tensor); coh 0..1 tells how clear it is. */
export function tangent(g: Float32Array, w: number, h: number, sig: number) {
  const n = w * h, s = blur(g, w, h, 1), xx = new Float32Array(n), xy = new Float32Array(n), yy = new Float32Array(n)
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, gx = s[i - w + 1] + 2 * s[i + 1] + s[i + w + 1] - s[i - w - 1] - 2 * s[i - 1] - s[i + w - 1], gy = s[i + w - 1] + 2 * s[i + w] + s[i + w + 1] - s[i - w - 1] - 2 * s[i - w] - s[i - w + 1]
    xx[i] = gx * gx; xy[i] = gx * gy; yy[i] = gy * gy
  }
  const a = blur(xx, w, h, sig), b = blur(xy, w, h, sig), c = blur(yy, w, h, sig), tx = new Float32Array(n), ty = new Float32Array(n), coh = new Float32Array(n)
  for (let i = 0; i < n; i++) { const t = .5 * Math.atan2(2 * b[i], a[i] - c[i]); tx[i] = -Math.sin(t); ty[i] = Math.cos(t); coh[i] = Math.hypot(a[i] - c[i], 2 * b[i]) / (a[i] + c[i] + 1e-4) }        // along the edge
  return { tx, ty, coh }
}
/** Coherent lines (Kang): difference of Gaussians across the edge, then a sum along it. Gives long, calm strokes. */
export function flowLines(g: Float32Array, w: number, h: number, sig: number) {
  const n = w * h, { tx, ty } = tangent(g, w, h, 3.2)
  const at = (q: Float32Array, x: number, y: number) => {
    x = x < 0 ? 0 : x > w - 1.001 ? w - 1.001 : x; y = y < 0 ? 0 : y > h - 1.001 ? h - 1.001 : y
    const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * w + i
    return (q[k] * (1 - u) + q[k + 1] * u) * (1 - v) + (q[k + w] * (1 - u) + q[k + w + 1] * u) * v
  }
  const R = Math.ceil(sig * 1.6 * 2.2), k1: number[] = [], k2: number[] = []; let s1 = 0, s2 = 0
  for (let r = -R; r <= R; r++) { const p = Math.exp(-r * r / (2 * sig * sig)), q = Math.exp(-r * r / (2 * (1.6 * sig) ** 2)); k1.push(p); k2.push(q); s1 += p; s2 += q }
  const K = k1.map((v, i) => v / s1 - .985 * k2[i] / s2), D = new Float32Array(n), out = new Float32Array(n)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; let v = 0; for (let r = -R; r <= R; r++) v += K[r + R] * at(g, x - ty[i] * r, y + tx[i] * r); D[i] = v }
  const S = 7, G = Array.from({ length: S + 1 }, (_, r) => Math.exp(-r * r / 18))
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; let v = D[i], m = 1
    for (const sg of [1, -1]) {
      let px = x, py = y, dx = tx[i] * sg, dy = ty[i] * sg
      for (let r = 1; r <= S; r++) {
        px += dx; py += dy
        if (px < 0 || py < 0 || px > w - 1 || py > h - 1) break
        const j = Math.round(py) * w + Math.round(px); v += D[j] * G[r]; m += G[r]
        const f = tx[j] * dx + ty[j] * dy < 0 ? -1 : 1; dx = tx[j] * f; dy = ty[j] * f
      }
    }
    out[i] = v / m
  }
  return out                                                                                                    // positive = dark line (g is darkness)
}
/** Threshold with hysteresis: a weaker line stays only if it continues a strong one. */
export function hyster(v: Float32Array, w: number, h: number, hi: number, lo: number) {
  const m = new Uint8Array(w * h), st: number[] = []
  for (let i = 0; i < v.length; i++) if (v[i] > hi) { m[i] = 1; st.push(i) }
  while (st.length) { const i = st.pop()!, x = i % w; if (!x || x === w - 1) continue; for (const j of [i - w - 1, i - w, i - w + 1, i - 1, i + 1, i + w - 1, i + w, i + w + 1]) if (j >= 0 && j < v.length && !m[j] && v[j] > lo) { m[j] = 1; st.push(j) } }
  return m
}
/** Parallel lines at an angle, only where it is darker than the threshold. They wave slightly so they do not look mechanical. */
export function hatch(d: Float32Array, w: number, h: number, ang: number, gap: number, th: number, off = 0): Line[] {
  const out: Line[] = [], c = Math.cos(ang), s = Math.sin(ang), R = Math.hypot(w, h) / 2, cx = w / 2, cy = h / 2
  let n = 0
  for (let q = -R + off; q < R; q += gap, n++) {
    let run: Line = [], miss = 0
    const end = () => { if (run.length > 1 && Math.hypot(run[0][0] - run[run.length - 1][0], run[0][1] - run[run.length - 1][1]) > gap * 1.1) out.push(run); run = [] }
    for (let t = -R; t <= R; t += 2) {
      const wob = Math.sin(t * .021 + n * 1.7) * gap * .09, x = cx + t * c - (q + wob) * s, y = cy + t * s + (q + wob) * c
      const ok = x >= 1 && y >= 1 && x < w - 1 && y < h - 1 && d[Math.round(y) * w + Math.round(x)] > (run.length ? th - .025 : th + .015)
      if (ok) { run.push([x, y]); miss = 0 } else if (run.length && ++miss > 1) end()
    }
    end()
  }
  return out
}
/** Lines of equal level (marching squares), joined into long curves. */
export function iso(d: Float32Array, w: number, h: number, lv: number, minLen: number, smooth: number): Line[] {
  const next = new Map<number, number[]>(), pt = new Map<number, Pt>(), H = (x: number, y: number) => 2 * (y * w + x), V = (x: number, y: number) => 2 * (y * w + x) + 1
  const link = (a: number, b: number) => { next.has(a) ? next.get(a)!.push(b) : next.set(a, [b]); next.has(b) ? next.get(b)!.push(a) : next.set(b, [a]) }
  const val = (x: number, y: number) => x <= 0 || y <= 0 || x >= w - 1 || y >= h - 1 ? -1e-3 : d[y * w + x]
  const f = (a: number, b: number) => Math.min(1, Math.max(0, (lv - a) / (b - a)))
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
    const a = val(x, y), b = val(x + 1, y), c = val(x + 1, y + 1), e = val(x, y + 1), A = a > lv, B = b > lv, C = c > lv, E = e > lv, k: number[] = []
    if (A !== B) { const i = H(x, y); pt.set(i, [x + f(a, b), y]); k.push(i) }
    if (B !== C) { const i = V(x + 1, y); pt.set(i, [x + 1, y + f(b, c)]); k.push(i) }
    if (C !== E) { const i = H(x, y + 1); pt.set(i, [x + f(e, c), y + 1]); k.push(i) }
    if (E !== A) { const i = V(x, y); pt.set(i, [x, y + f(a, e)]); k.push(i) }
    if (k.length === 2) link(k[0], k[1]); else if (k.length === 4) { if (A === (a + b + c + e) / 4 > lv) { link(k[0], k[1]); link(k[2], k[3]) } else { link(k[0], k[3]); link(k[1], k[2]) } }
  }
  const out: Line[] = [], used = new Set<number>()
  for (const s of next.keys()) {
    if (used.has(s)) continue
    const p: Line = []; let c: number | undefined = s
    while (c !== undefined) { used.add(c); p.push(pt.get(c)!); c = next.get(c)!.find(n => !used.has(n)) }
    if (next.get(p.length > 2 ? s : -1)?.length === 2 && p.length > 3) p.push(p[0])
    let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])
    if (L < minLen) continue
    // drop the part that only follows the edge of the image
    let run: Line = []; const edge = (q: Pt) => q[0] < 1.2 || q[1] < 1.2 || q[0] > w - 2.2 || q[1] > h - 2.2
    for (const q of soften(p, smooth)) if (edge(q)) { if (run.length > 3) out.push(run); run = [] } else run.push(q)
    if (run.length > 3) out.push(run)
  }
  return out
}

export interface Dots { X: Float32Array; Y: Float32Array; N: number; C: number; f: number; w: number; h: number; gw: number; gh: number; bucket: () => number[][] }
/** N points, denser where it is darker; coordinates are in the reduced image, f maps them back. */
export function stipple(im: Gray, src: Float32Array, N: number, pow: number, seed: number): Dots | null {
  // points spread by darkness (Lloyd)
  const f = Math.max(1, Math.max(im.w, im.h) / 420), w = Math.floor(im.w / f), h = Math.floor(im.h / f), d = new Float32Array(w * h)
  const sm = blur(src, im.w, im.h, f * .5); let tot = 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = sm[Math.min(im.h - 1, Math.round(y * f)) * im.w + Math.min(im.w - 1, Math.round(x * f))]; tot += d[y * w + x] = v < .06 ? 0 : v ** pow }
  if (tot < 1) return null
  const rnd = rng(seed)
  const X = new Float32Array(N), Y = new Float32Array(N)
  { let k = 0, acc = 0; const st = tot / N; let next = rnd() * st; for (let y = 0; y < h && k < N; y++) for (let xx = 0; xx < w && k < N; xx++) { const x = y & 1 ? w - 1 - xx : xx; acc += d[y * w + x]; while (acc > next && k < N) { X[k] = x + rnd(); Y[k++] = y + rnd(); next += st } } while (k < N) { X[k] = rnd() * w; Y[k++] = rnd() * h } }
  const C = Math.max(2, Math.sqrt(w * h / N)), gw = Math.ceil(w / C) + 1, gh = Math.ceil(h / C) + 1
  const bucket = () => { const g: number[][] = Array.from({ length: gw * gh }, () => []); for (let i = 0; i < N; i++) g[Math.min(gh - 1, Math.max(0, Math.floor(Y[i] / C))) * gw + Math.min(gw - 1, Math.max(0, Math.floor(X[i] / C)))].push(i); return g }
  for (let it = 0; it < 14; it++) {
    const g = bucket(), sx = new Float64Array(N), sy = new Float64Array(N), sw = new Float64Array(N)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = d[y * w + x]; if (!v) continue
      const cx = Math.floor(x / C), cy = Math.floor(y / C); let b = -1, bd = Infinity
      for (let r = 0; r < 14 && (b < 0 || bd > ((r - 1) * C) ** 2); r++) for (let j = Math.max(0, cy - r); j <= Math.min(gh - 1, cy + r); j++) for (let i = Math.max(0, cx - r); i <= Math.min(gw - 1, cx + r); i++) {
        if (r && Math.max(Math.abs(i - cx), Math.abs(j - cy)) !== r) continue
        for (const q of g[j * gw + i]) { const e = (X[q] - x) ** 2 + (Y[q] - y) ** 2; if (e < bd) { bd = e; b = q } }
      }
      if (b >= 0) { sx[b] += v * (x + .5); sy[b] += v * (y + .5); sw[b] += v }
    }
    for (let i = 0; i < N; i++) if (sw[i] > 0) { X[i] = sx[i] / sw[i]; Y[i] = sy[i] / sw[i] }
  }
  return { X, Y, N, C, f, w, h, gw, gh, bucket }
}
/** Corner rounding (Chaikin). */
export function round(p: Line): Line {
  for (let k = 0; k < 2; k++) { const q: Line = [p[0]]; for (let i = 0; i < p.length - 1; i++) { const a = p[i], b = p[i + 1]; q.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]) } q.push(p[p.length - 1]); p = q }
  return p
}
