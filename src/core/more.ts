import { clipLine, type Line, type Pt } from './geo'
import { blur, darkness, hatch, rad, rng, round, stipple, tangent, times, tones, type ArtOpts, type Gray } from './raster'
import { sketchLines } from './classic'
import { glyph } from './strokes'

const T2 = 2 * Math.PI, big = (im: Gray) => Math.max(im.w, im.h)
const see = (d: Float32Array, w: number, h: number) => (x: number, y: number) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= w || y >= h ? -1 : d[y * w + x] }
const len = (l: Line) => { let s = 0; for (let i = 1; i < l.length; i++) s += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); return s }
/** Keeps only the parts of a path where the condition holds; one missed point does not break the stroke. */
function runs(p: Line, ok: (q: Pt, on: boolean, i: number) => boolean, min: number, out: Line[]) {
  let run: Line = [], miss = 0
  const end = () => { if (run.length > 1 && len(run) >= min) out.push(run); run = [] }
  p.forEach((q, i) => { if (ok(q, run.length > 0, i)) { run.push(q); miss = 0 } else if (run.length && ++miss > 1) end() }); end()
}
const ring = (x: number, y: number, r: number, n = Math.max(7, Math.round(r * 2.2))): Line => Array.from({ length: n + 1 }, (_, i) => [x + r * Math.cos(T2 * i / n), y + r * Math.sin(T2 * i / n)] as Pt)
/** A solid circle in one stroke: spiral from the center, then the rim. */
function disc(x: number, y: number, r: number, gap: number): Line {
  if (r < gap) return ring(x, y, r)
  const p: Line = []; for (let a = 0; ; a += .55) { const q = gap * a / T2; if (q >= r) break; p.push([x + q * Math.cos(a), y + q * Math.sin(a)]) }
  const a0 = r / gap * T2, n = Math.max(10, Math.round(r * 2)); for (let i = 0; i <= n; i++) p.push([x + r * Math.cos(a0 + T2 * i / n), y + r * Math.sin(a0 + T2 * i / n)])
  return p
}
/** Threshold for line number n: every fourth one also runs through light areas, the others join as it gets darker. */
const LEVEL = [.13, .55, .33, .55], shift = (o: ArtOpts) => (50 - o.dark) / 50 * .2

/** Like a portrait by hand: soft shading from slanted lines in three densities, hair and beard from short hairs, clean outlines. */
export function portrait(im: Gray, o: ArtOpts) {
  const { w, h } = im, n = w * h, u = big(im) / 900, s = Float32Array.from(im.d).sort(), q = (v: number) => s[Math.floor((n - 1) * v)], lo = q(.01), hi = Math.max(lo + 20, q(.985))
  const g = Float32Array.from(im.d, v => { v = Math.min(1, Math.max(0, (v - lo) / (hi - lo))); return o.invert ? 1 - v : v }), il = blur(g, w, h, 76 * u), L = q(.9), top = o.invert ? 1 : Math.max(.3, (L - lo) / (hi - lo))
  let T: Float32Array = Float32Array.from(g, (v, i) => Math.min(1.4, v / Math.max(il[i], .1)) ** .72 * Math.min(1.1, Math.max(.05, v / top)) ** .38)          // reflectance without large shadows, plus a little of the real light
  T = blur(T, w, h, 1.6 * u); const p80 = Float32Array.from(T).sort()[Math.floor(n * .8)] || 1, a = blur(T, w, h, 1.2 * u), b = blur(T, w, h, 10 * u), D = new Float32Array(n)
  for (let i = 0; i < n; i++) D[i] = Math.min(1, Math.max(0, 1 - (T[i] + .9 * (a[i] - b[i])) / p80))
  // hairs: dark with fine texture
  const f1 = blur(g, w, h, 1 * u), f2 = blur(g, w, h, 5 * u), e = new Float32Array(n); for (let i = 0; i < n; i++) e[i] = Math.min(.07, Math.abs(f1[i] - f2[i]))
  const tex = blur(e, w, h, 11 * u), dk = blur(D, w, h, 7 * u), H = new Float32Array(n), S = blur(D, w, h, 2.6 * u), sh = shift(o)
  for (let i = 0; i < n; i++) H[i] = Math.min(1, Math.max(0, (tex[i] * (.3 + dk[i]) - .0085) / .009))
  for (let i = 0; i < n; i++) S[i] = S[i] * (1 - .9 * H[i]) * (1 - .3 * Math.min(1, Math.max(0, (dk[i] - .6) / .3)))        // hairs instead of hatching; large black areas stay airy
  fadeInto(S, D, w, h, o.fade)
  const p = 3.7 * u * times(o.size), A = rad(-52 + o.angle), out: Line[] = [], add = (l: Line[], m: number) => { for (const x of l) if (len(x) >= m) out.push(x) }
  add(hatch(S, w, h, A, 4 * p, .15 + sh), 15 * u); add(hatch(S, w, h, A, 4 * p, .27 + sh, 2 * p), 9 * u); add(hatch(S, w, h, A, 2 * p, .42 + sh, p), 7 * u); add(hatch(S, w, h, A + 1.4, 1.5 * p, .58 + sh), 7 * u)
  const { tx, ty } = tangent(f1, w, h, 5 * u), R = rng(o.seed), st = 7.6 * u * times(o.size) ** .7, at = see(D, w, h)
  for (let y = st / 2; y < h; y += st) for (let x = st / 2; x < w; x += st) {
    const X = x + (R() - .5) * st * .9, Y = y + (R() - .5) * st * .9, v = at(X, Y), i = Math.round(Y) * w + Math.round(X); if (v < 0 || H[i] < .3 || R() > (v - .02 + (o.dark - 50) / 220) / .55 * H[i]) continue
    const L2 = (7 + 9 * R()) * u, half = (sg: number) => { let px = X, py = Y, dx = tx[i] * sg, dy = ty[i] * sg; const l: Line = []; for (let k = 0; k < 4; k++) { px += dx * L2 / 4; py += dy * L2 / 4; if (px < 1 || py < 1 || px > w - 2 || py > h - 2) break; l.push([px, py]); const j = Math.round(py) * w + Math.round(px), f = tx[j] * dx + ty[j] * dy < 0 ? -1 : 1; dx = dx * .5 + tx[j] * f * .5; dy = dy * .5 + ty[j] * f * .5 } return l }
    const l: Line = [...half(-1).reverse(), [X, Y], ...half(1)]; if (l.length > 2) out.push(l)
  }
  // pupils, nostrils and anything else fully black
  const K = blur(D, w, h, 1.2 * u); for (let i = 0; i < n; i++) K[i] *= 1 - .4 * Math.min(1, Math.max(0, (il[i] < .3 ? 1 : 0)))
  add(hatch(K, w, h, A + .5, 2.6 * u, .8 + sh * .3), 4 * u)
  return out.concat(sketchLines(im, { ...o, detail: o.detail - 4, clean: o.clean + 12 }, darkness(im, { ...o, dark: 50 }, .7)))
}
function fadeInto(S: Float32Array, D: Float32Array, w: number, h: number, f: number) { if (f > 0) { const e = 1.35 - f / 100 * .75; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const r = Math.hypot((x / w - .5) * 2, (y / h - .5) * 2), k = Math.min(1, Math.max(0, (e - r) / .3)); S[y * w + x] *= k; D[y * w + x] *= k } } }

/** Curves that follow the direction field and keep their distance; the spacing depends on darkness. */
function streams(w: number, h: number, dir: (x: number, y: number) => Pt, sep: (x: number, y: number) => number, lo: number, hi: number, R: () => number, max: number): Line[] {
  const C = lo, gw = Math.ceil(w / C) + 1, gh = Math.ceil(h / C) + 1, cell: number[][] = new Array(gw * gh), out: Line[] = [], ds = Math.max(.8, lo * .5)
  const free = (x: number, y: number, r: number, own: number) => {
    const k = Math.ceil(r / C), cx = Math.floor(x / C), cy = Math.floor(y / C), r2 = r * r
    for (let j = Math.max(0, cy - k); j <= Math.min(gh - 1, cy + k); j++) for (let i = Math.max(0, cx - k); i <= Math.min(gw - 1, cx + k); i++) { const c = cell[j * gw + i]; if (c) for (let q = 0; q < c.length; q += 3) if (c[q + 2] !== own && (c[q] - x) ** 2 + (c[q + 1] - y) ** 2 < r2) return false }
    return true
  }
  const seeds: Pt[] = []; for (let y = lo / 2; y < h; y += lo * 1.4) for (let x = lo / 2; x < w; x += lo * 1.4) seeds.push([x + (R() - .5) * lo, y + (R() - .5) * lo])
  for (let i = seeds.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)), t = seeds[i]; seeds[i] = seeds[j]; seeds[j] = t }
  let id = 0
  for (const [sx, sy] of seeds) {
    const s0 = sep(sx, sy); if (s0 > hi || !free(sx, sy, s0, -1)) continue
    id++; const half = (sg: number) => {
      const l: Line = []; let x = sx, y = sy, [dx, dy] = dir(x, y); dx *= sg; dy *= sg
      for (let k = 0; k * ds < max / 2; k++) { x += dx * ds; y += dy * ds; if (x < 1 || y < 1 || x > w - 2 || y > h - 2) break; const s = sep(x, y); if (s > hi || !free(x, y, s * .62, id)) break; l.push([x, y]); const [a, b] = dir(x, y), f = a * dx + b * dy < 0 ? -1 : 1; dx = a * f; dy = b * f }
      return l
    }
    const l: Line = [...half(-1).reverse(), [sx, sy], ...half(1)]; if (len(l) < lo * 2.5) continue
    for (const p of l) { const c = Math.floor(p[1] / C) * gw + Math.floor(p[0] / C); (cell[c] ??= []).push(p[0], p[1], id) }
    out.push(l)
  }
  return out
}
const spread = (im: Gray, o: ArtOpts) => { const u = big(im) / 900, d = blur(tones(im, o), im.w, im.h, 2 * u), at = see(d, im.w, im.h), lo = 3.4 * u * 2 ** ((55 - o.detail) / 60), hi = lo * 6; return { u, lo, hi, sep: (x: number, y: number) => { const v = at(x, y); return v < .07 ? 1e9 : Math.min(hi, lo / Math.max(.1, v) ** 1.1) } } }
export function strokes(im: Gray, o: ArtOpts) {
  const { w, h } = im, s = spread(im, o), { tx, ty } = tangent(blur(darkness(im, o, .4), w, h, 2 * s.u), w, h, 7 * s.u), a = rad(o.angle), c = Math.cos(a), z = Math.sin(a)
  return streams(w, h, (x, y) => { const i = Math.round(y) * w + Math.round(x), p = tx[i] ?? 1, q = ty[i] ?? 0; return [p * c - q * z, p * z + q * c] }, s.sep, s.lo, s.hi, rng(o.seed), 70 * s.u * times(o.size))
}
export function wind(im: Gray, o: ArtOpts) {
  const s = spread(im, o), R = rng(o.seed), k = 3.2 / big(im) / times(o.size), ph = Array.from({ length: 5 }, () => [R() * T2, (R() - .5) * 2, (R() - .5) * 2]), a = rad(o.angle)
  return streams(im.w, im.h, (x, y) => { let v = a; for (const [f, p, q] of ph) v += .75 * Math.sin(f + (x * p + y * q) * k * 1.6); return [Math.cos(v), Math.sin(v)] }, s.sep, s.lo, s.hi, R, 1e4)
}
/** Like on a banknote: lines bend slightly with the light and density makes the shading. */
export function engraving(im: Gray, o: ArtOpts) {
  const { w, h } = im, d = tones(im, o), gap = big(im) / (110 + o.detail * 1.3), sm = blur(d, w, h, gap * .7), rel = see(blur(d, w, h, gap * 4), w, h), at = see(sm, w, h), out: Line[] = [], a = rad(o.angle), c = Math.cos(a), s = Math.sin(a), R = Math.hypot(w, h) / 2, sh = shift(o)
  let n = 0
  for (let q = -R; q < R; q += gap, n++) { const p: Line = []; for (let t = -R; t <= R; t += gap * .6) { const x = w / 2 + t * c - q * s, y = h / 2 + t * s + q * c, e = -Math.max(0, rel(x, y)) * gap * 7 * (o.size / 50); p.push([x - e * s, y + e * c]) } runs(p, ([x, y], on) => at(x, y) > LEVEL[n % 4] + sh * .5 + (on ? -.02 : .02), gap * 2.5, out) }
  return out
}
export function rings(im: Gray, o: ArtOpts) {
  const { w, h } = im, gap = big(im) / (100 + o.detail * 1.3), at = see(blur(tones(im, o), w, h, gap * .7), w, h), out: Line[] = [], R = Math.hypot(w, h) / 2, sh = shift(o) * .5
  for (let r = gap, n = 1; r < R; r += gap, n++) runs(ring(w / 2, h / 2, r, Math.max(12, Math.round(T2 * r / gap / .6))), ([x, y], on) => at(x, y) > LEVEL[n % 4] + sh + (on ? -.02 : .02), gap * 2.5, out)
  return out
}
export function rays(im: Gray, o: ArtOpts) {
  const { w, h } = im, gap = big(im) / (100 + o.detail * 1.3), at = see(blur(tones(im, o), w, h, gap * .7), w, h), out: Line[] = [], R = Math.hypot(w, h) / 2, N = 2 ** Math.ceil(Math.log2(T2 * R / gap)), sh = shift(o) * .5
  for (let i = 0; i < N; i++) {
    let z = 0; while (z < 12 && !(i >> z & 1)) z++                                                                  // the "rounder" the number, the closer to the center the ray starts
    const a = T2 * i / N + rad(o.angle), step = 2 ** z * T2 / N, p: Line = []; for (let r = gap * 2; r < R; r += gap * .7) p.push([w / 2 + r * Math.cos(a), h / 2 + r * Math.sin(a)])
    runs(p, ([x, y], on) => { const v = at(x, y); return v > .1 + sh && Math.hypot(x - w / 2, y - h / 2) * step * (on ? 1.06 : 1) > gap * .8 / Math.max(.12, v - sh) ** .9 / 2 }, gap * 2.5, out)
  }
  return out
}
export function relief(im: Gray, o: ArtOpts) {
  const { w, h } = im, rows = Math.round(45 + o.detail * .8), gap = h / rows, st = Math.max(1, gap * .22), n = Math.floor(w / st), d = blur(darkness(im, o, .35), w, h, gap * .45), at = see(d, w, h), top = new Float64Array(n + 1).fill(Infinity), out: Line[] = [], amp = gap * 4.5 * (o.size / 50)
  for (let r = rows - 1; r >= 0; r--) {
    let run: Line = []; const end = () => { if (run.length > 2) out.push(run); run = [] }
    for (let i = 0; i <= n; i++) { const x = Math.min(w - 1, i * st), y = (r + .5) * gap - at(x, Math.min(h - 1, (r + .5) * gap)) * amp; if (y < top[i] - gap * .08) { run.push([x, y]); top[i] = y } else end() }
    end()
  }
  return out
}
export function loops(im: Gray, o: ArtOpts) {
  const { w, h } = im, rows = Math.round(34 + o.detail * .55), gap = h / rows, at = see(blur(tones(im, o), w, h, gap * .3), w, h), out: Line[] = [], amp = gap * .62 * times(o.size) ** .7
  let run: Line = [], ph = 0, blank = 0; const st = gap * .045, end = () => { if (run.length > 8) out.push(run); run = [] }
  for (let r = 0; r < rows; r++) for (let t = 0; t < w; t += st) {
    const x = r & 1 ? w - 1 - t : t, y = (r + .5) * gap, v = Math.max(0, at(x, y)); if (v < .05) { if (++blank * st > gap * 2) { end(); continue } } else blank = 0
    ph += st / gap * (3 + 10 * v); const q = amp * v ** .8; run.push([x + q * Math.cos(ph), y + q * Math.sin(ph)])
  }
  end(); return out
}
/** Hilbert curve that gets finer in dark areas. */
export function maze(im: Gray, o: ArtOpts) {
  const { w, h } = im, S = big(im), N = 256, d = tones(im, o), mip: Float32Array[] = [new Float32Array(N * N)], x0 = (w - S) / 2, y0 = (h - S) / 2, sm = see(blur(d, w, h, S / N * .5), w, h), R = rng(o.seed)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) mip[0][y * N + x] = sm(x0 + (x + .5) * S / N, y0 + (y + .5) * S / N)
  for (let n = N / 2; n >= 1; n /= 2) { const a = mip[mip.length - 1], b = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = 4 * y * n + 2 * x; b[y * n + x] = (a[i] + a[i + 1] + a[i + 2 * n] + a[i + 2 * n + 1]) / 4 } mip.push(b) }
  const out: Line[] = [], thin = 5.4 * 2 ** ((55 - o.detail) / 55) * S / 900; let run: Line = []
  const go = (x: number, y: number, ax: number, ay: number, bx: number, by: number, l: number) => {
    const c = S / 2 ** l, mx = x + (ax + bx) / 2, my = y + (ay + by) / 2, n = 2 ** l, m = mip[8 - l], v = m[Math.min(n - 1, Math.max(0, Math.floor(my * n))) * n + Math.min(n - 1, Math.max(0, Math.floor(mx * n)))]
    if (l > 2 && v < .045) { if (run.length > 2) out.push(run); run = []; return }
    if (l < 3 || (l < 8 && c / 2 > thin * .72 / Math.max(.05, v) * (.8 + .4 * R()))) {
      go(x, y, bx / 2, by / 2, ax / 2, ay / 2, l + 1); go(x + ax / 2, y + ay / 2, ax / 2, ay / 2, bx / 2, by / 2, l + 1); go(x + ax / 2 + bx / 2, y + ay / 2 + by / 2, ax / 2, ay / 2, bx / 2, by / 2, l + 1); go(x + ax / 2 + bx, y + ay / 2 + by, -bx / 2, -by / 2, -ax / 2, -ay / 2, l + 1)
    } else run.push([x0 + mx * S, y0 + my * S])
  }
  go(0, 0, 1, 0, 0, 1, 0); if (run.length > 2) out.push(run); return out
}
/** Scribbles until it is dark: each stroke picks the direction with the most shadow left. */
export function scribble(im: Gray, o: ArtOpts) {
  const f = big(im) / 340, w = Math.floor(im.w / f), h = Math.floor(im.h / f), sm = blur(tones(im, o), im.w, im.h, f * .6), d = new Float32Array(w * h), R = rng(o.seed), B = 12, bw = Math.ceil(w / B), bh = Math.ceil(h / B), out: Line[] = []
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + x] = sm[Math.min(im.h - 1, Math.round(y * f)) * im.w + Math.min(im.w - 1, Math.round(x * f))]
  const sum = new Float32Array(bw * bh), ink = .3 * 2 ** ((55 - o.detail) / 45); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sum[Math.floor(y / B) * bw + Math.floor(x / B)] += d[y * w + x]
  const reach = 9 * times(o.size), bent = o.angle !== 0
  for (let left = 14000; left > 0;) {
    let b = 0; for (let i = 1; i < sum.length; i++) if (sum[i] > sum[b]) b = i
    if (sum[b] < B * B * .07) break
    let bx = 0, by = 0, bv = -1; for (let k = 0; k < 24; k++) { const x = (b % bw) * B + Math.floor(R() * B), y = Math.floor(b / bw) * B + Math.floor(R() * B); if (x < w && y < h && d[y * w + x] > bv) { bv = d[y * w + x]; bx = x; by = y } }
    if (bv < .05) { sum[b] = 0; continue }
    const l: Line = [[bx, by]]
    for (let s = 0; s < 70; s++) {
      let best = 0, B2: Pt | null = null
      for (let k = 0; k < 22; k++) { const a = bent && k & 1 ? rad(o.angle) + (R() < .5 ? 0 : Math.PI) + (R() - .5) * .3 : R() * T2, q = reach * (.35 + .9 * R()), ex = bx + q * Math.cos(a), ey = by + q * Math.sin(a); if (ex < 0 || ey < 0 || ex > w - 1 || ey > h - 1) continue; let v = 0; const n = Math.ceil(q); for (let i = 1; i <= n; i++) v += d[Math.round(by + (ey - by) * i / n) * w + Math.round(bx + (ex - bx) * i / n)]; v /= n; if (v > best) { best = v; B2 = [ex, ey] } }
      if (!B2 || best < .11) break
      const n = Math.ceil(Math.hypot(B2[0] - bx, B2[1] - by)); for (let i = 0; i <= n; i++) { const x = Math.round(bx + (B2[0] - bx) * i / n), y = Math.round(by + (B2[1] - by) * i / n); for (const [e, g, m] of [[0, 0, 1], [1, 0, .4], [-1, 0, .4], [0, 1, .4], [0, -1, .4]]) { const X = x + e, Y = y + g; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X, t = Math.min(d[j], ink * m); d[j] -= t; sum[Math.floor(Y / B) * bw + Math.floor(X / B)] -= t } }
      ;[bx, by] = B2; l.push(B2); left--
    }
    if (l.length > 2) out.push(round(l).map(p => [p[0] * f, p[1] * f] as Pt)); else { const x0 = Math.floor(l[0][0]), y0 = Math.floor(l[0][1]), j = y0 * w + x0; sum[b] -= d[j] + .5; d[j] = 0; left-- }
  }
  return out
}
export function dots(im: Gray, o: ArtOpts) {
  const s = stipple(im, tones(im, o), Math.round(500 + o.detail * 30), 1.35, o.seed); if (!s) return []
  const r = 1.15 * big(im) / 900 * times(o.size); return Array.from(s.X, (x, i) => disc(x * s.f, s.Y[i] * s.f, r, 1.6 * big(im) / 900))
}
/** A grid at an angle: calls f for the center of every cell inside the image. */
function cells(im: Gray, c: number, ang: number, f: (x: number, y: number) => void) { const R = Math.hypot(im.w, im.h) / 2, k = Math.cos(ang), s = Math.sin(ang), n = Math.ceil(R / c); for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { const x = im.w / 2 + (i * k - j * s) * c, y = im.h / 2 + (i * s + j * k) * c; if (x > 0 && y > 0 && x < im.w && y < im.h) f(x, y) } }
export function halftone(im: Gray, o: ArtOpts) {
  const c = big(im) / (32 + o.detail * .6), at = see(blur(tones(im, o), im.w, im.h, c * .4), im.w, im.h), out: Line[] = [], g = 2.6 * big(im) / 900 * times(100 - o.size)
  cells(im, c, rad(45 + o.angle), (x, y) => { const v = at(x, y); if (v > .07) out.push(disc(x, y, c * .52 * Math.sqrt(Math.min(1, v)), g)) }); return out
}
export function pixels(im: Gray, o: ArtOpts) {
  const c = big(im) / (24 + o.detail * .55), at = see(blur(tones(im, o), im.w, im.h, c * .4), im.w, im.h), out: Line[] = [], k = Math.cos(rad(o.angle)), s = Math.sin(rad(o.angle)), M = Math.max(2, Math.round(4 * times(o.size)))
  cells(im, c, rad(o.angle), (x, y) => { const n = Math.round(at(x, y) * (M + .4)); if (n < 1) return; const l: Line = []; for (let i = 0; i < n; i++) { const q = c * .44 * (1 - i / M); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]]) l.push([x + (a * k - b * s) * q, y + (a * s + b * k) * q]) } out.push(l) }); return out
}
export function crossstitch(im: Gray, o: ArtOpts) {
  const c = big(im) / (26 + o.detail * .5), at = see(blur(tones(im, o), im.w, im.h, c * .4), im.w, im.h), out: Line[] = [], k = Math.cos(rad(o.angle)), s = Math.sin(rad(o.angle)), z = c * .4 * times(o.size) ** .4
  const p = (x: number, y: number, a: number, b: number): Pt => [x + (a * k - b * s) * z, y + (a * s + b * k) * z]
  cells(im, c, rad(o.angle), (x, y) => { const v = at(x, y); if (v > .12) out.push([p(x, y, -1, 1), p(x, y, 1, -1)]); if (v > .32) out.push([p(x, y, -1, -1), p(x, y, 1, 1)]); if (v > .56) out.push([p(x, y, -1, 0), p(x, y, 1, 0)]); if (v > .74) out.push([p(x, y, 0, -1), p(x, y, 0, 1)]) }); return out
}
export function letters(im: Gray, o: ArtOpts) {
  const { w, h } = im, rows = Math.round(20 + o.detail * .42), row = h / rows, at = see(blur(tones(im, o), w, h, row * .3), w, h), W = [...((o.word.trim() || 'I LOVE YOU').toUpperCase() + '  ')], out: Line[] = [], u = big(im) / 900; let n = 0
  for (let r = 0; r < rows; r++) for (let x = 0; x < w;) {
    const v = at(x + row * .3, (r + .5) * row); if (v < .1) { x += row * .45; continue }
    const g = glyph(W[n++ % W.length]); if (!g || !g.l.length) { x += row * .22; continue }
    const k = row / 10 * (.42 + .5 * v) * times(o.size) ** .35, y = (r + .5) * row + 5 * k; const B = v > .72 ? 3 : v > .5 ? 2 : 1
    for (const l of g.l) { const q: Line = []; for (let b = 0; b < B; b++) { const c = l.map(p => [x + p[0] * k + b * 1.3 * u, y - p[1] * k + (b & 1) * .7 * u] as Pt); q.push(...(b & 1 ? c.reverse() : c)) } out.push(q) }        // bolder letter: back and forth without lifting
    x += (g.w + 2) * k
  }
  return out
}
export function comic(im: Gray, o: ArtOpts) {
  const { w, h } = im, u = big(im) / 900, d = blur(tones(im, o), w, h, 2.2 * u), c = 11 * u * times(o.size) ** .7, at = see(blur(d, w, h, 2 * u), w, h), out: Line[] = [], sh = shift(o)
  cells(im, c, rad(45 + o.angle), (x, y) => { const v = at(x, y); if (v > .24 + sh && v < .66 + sh) out.push(disc(x, y, c * (.1 + .34 * (v - .24 - sh) / .42), 2.4 * u)) })
  return out.concat(hatch(d, w, h, rad(-45 + o.angle), 2.8 * u, .68 + sh).filter(l => len(l) > 8 * u), sketchLines(im, { ...o, clean: o.clean + 15 }, darkness(im, { ...o, dark: 50 }, .7)))
}

/** Delaunay (Bowyer-Watson). Returns triangles as indices. */
export function delaunay(P: Pt[], S: number): [number, number, number][] {
  const n = P.length, Q = [...P, [-9 * S, -9 * S], [19 * S, -9 * S], [S / 2, 19 * S]] as Pt[]; type Tri = { a: number; b: number; c: number; x: number; y: number; r: number }
  const mk = (a: number, b: number, c: number): Tri => { const [A, B, C] = [Q[a], Q[b], Q[c]], D = 2 * (A[0] * (B[1] - C[1]) + B[0] * (C[1] - A[1]) + C[0] * (A[1] - B[1])) || 1e-9, s = (p: Pt) => p[0] * p[0] + p[1] * p[1], x = (s(A) * (B[1] - C[1]) + s(B) * (C[1] - A[1]) + s(C) * (A[1] - B[1])) / D, y = (s(A) * (C[0] - B[0]) + s(B) * (A[0] - C[0]) + s(C) * (B[0] - A[0])) / D; return { a, b, c, x, y, r: (A[0] - x) ** 2 + (A[1] - y) ** 2 } }
  let live = [mk(n, n + 1, n + 2)]; const done: Tri[] = [], ord = P.map((_, i) => i).sort((i, j) => P[i][0] - P[j][0])
  for (const i of ord) {
    const [x, y] = P[i], E = new Map<number, [number, number]>(), keep: Tri[] = []
    for (const t of live) {
      const dx = x - t.x; if (dx > 0 && dx * dx > t.r) { done.push(t); continue }
      if (dx * dx + (y - t.y) ** 2 >= t.r) { keep.push(t); continue }
      for (const [a, b] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]] as [number, number][]) { const k = Math.min(a, b) * (n + 3) + Math.max(a, b); if (E.has(k)) E.delete(k); else E.set(k, [a, b]) }
    }
    for (const [a, b] of E.values()) keep.push(mk(a, b, i)); live = keep
  }
  return [...done, ...live].filter(t => t.a < n && t.b < n && t.c < n).map(t => [t.a, t.b, t.c])
}
export function triangles(im: Gray, o: ArtOpts) {
  const { w, h } = im, S = big(im), u = S / 900, d = tones(im, o), s = blur(d, w, h, 3 * u), e = new Float32Array(w * h), R = rng(o.seed), out: Line[] = []
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; e[i] = Math.min(1, .07 + Math.hypot(s[i + 1] - s[i - 1], s[i + w] - s[i - w]) * 9 / u ** -1) }
  const st = stipple(im, e, Math.round(90 + o.detail * 7), 1.2, o.seed), P: Pt[] = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]
  for (let i = 1; i < 6; i++) { const a = i / 6 + (R() - .5) * .08, b = i / 6 + (R() - .5) * .08; P.push([a * w, 0], [b * w, h - 1], [0, b * h], [w - 1, a * h]) }
  if (st) for (let i = 0; i < st.N; i++) P.push([st.X[i] * st.f, st.Y[i] * st.f])
  const seen = new Set<number>(), at = see(blur(d, w, h, 2 * u), w, h), base = 3.2 * u * times(o.size)
  for (const t of delaunay(P, S)) {
    const [A, B, C] = t.map(i => P[i]); for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) { const a = Math.min(t[i], t[j]), b = Math.max(t[i], t[j]), k = a * P.length + b; if (!seen.has(k)) { seen.add(k); out.push([P[a], P[b]]) } }
    let v = 0, m = 0; for (let i = 0; i <= 5; i++) for (let j = 0; i + j <= 5; j++) { const p = i / 5, q = j / 5, r = 1 - p - q; v += Math.max(0, at(A[0] * p + B[0] * q + C[0] * r, A[1] * p + B[1] * q + C[1] * r)); m++ } v /= m; if (v < .1) continue
    const a = rad(o.angle) + Math.floor(R() * 6) * Math.PI / 6, c = Math.cos(a), z = Math.sin(a), V = [A, B, C].map(p => -p[0] * z + p[1] * c), g = Math.min(26 * u, base / v ** 1.25); let flip = false
    for (let q = Math.min(...V) + g * .7; q < Math.max(...V); q += g) { const X: number[] = []; for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) if ((V[i] < q) !== (V[j] < q)) { const f = (q - V[i]) / (V[j] - V[i]), p = [A, B, C][i], r = [A, B, C][j]; X.push((p[0] + (r[0] - p[0]) * f) * c + (p[1] + (r[1] - p[1]) * f) * z) } if (X.length === 2 && Math.abs(X[0] - X[1]) > 2 * u) { X.sort((i, j) => flip ? j - i : i - j); flip = !flip; out.push(X.map(t => [t * c - q * z, t * z + q * c] as Pt)) } }
  }
  return out
}
/** Voronoi: small cells in dark areas, large ones in light areas. */
export function mosaic(im: Gray, o: ArtOpts) {
  const { w, h } = im, d = tones(im, o); for (let i = 0; i < d.length; i++) d[i] = Math.max(.075, d[i])
  const s = stipple(im, d, Math.round(300 + o.detail * 22), 1.7, o.seed), out: Line[] = []; if (!s) return out
  const P = Array.from(s.X, (x, i) => [x * s.f, s.Y[i] * s.f] as Pt), E = new Map<number, Pt>(), z = Math.min(1, .5 + o.size / 100)
  for (const t of delaunay(P, big(im))) {
    const [A, B, C] = t.map(i => P[i]), D = 2 * (A[0] * (B[1] - C[1]) + B[0] * (C[1] - A[1]) + C[0] * (A[1] - B[1])); if (Math.abs(D) < 1e-6) continue
    const q = (p: Pt) => p[0] * p[0] + p[1] * p[1], c: Pt = [(q(A) * (B[1] - C[1]) + q(B) * (C[1] - A[1]) + q(C) * (A[1] - B[1])) / D, (q(A) * (C[0] - B[0]) + q(B) * (A[0] - C[0]) + q(C) * (B[0] - A[0])) / D], m: Pt = [(A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3], v: Pt = [m[0] + (c[0] - m[0]) * z, m[1] + (c[1] - m[1]) * z]
    for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) { const k = Math.min(t[i], t[j]) * P.length + Math.max(t[i], t[j]), p = E.get(k); if (p) out.push(...clipLine([p, v], [0, 0, w - 1, h - 1], null)); else E.set(k, v) }
  }
  return out
}
export const blank = (): Line[] => []
