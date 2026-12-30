import type { Line, Pt } from './geo'
import { blur, box, darkness, flowLines, hatch, hyster, iso, rad, round, stipple, times, tones, trace, type ArtOpts, type Gray } from './raster'

export function sketchLines(im: Gray, o: ArtOpts, d: Float32Array) {
  const { w, h } = im, k = Math.max(w, h) / 900, soft = blur(d, w, h, 1.1 * k), v = flowLines(soft, w, h, 1.5 * k)
  const hi = .05 * 2 ** ((50 - o.detail) / 21), m = hyster(v, w, h, hi, hi * .36)
  return trace(m, w, h, Math.round((8 + o.clean * .62) * k), 4)
}
export function sketch(im: Gray, o: ArtOpts) {
  const { w, h } = im, d = darkness(im, { ...o, dark: 50 }, .7), out = sketchLines(im, o, d), gap = Math.max(w, h) / 104 * times(o.size), A = -.82 + rad(o.angle)
  const t = blur(darkness(im, { ...o, dark: 50 }, .1), w, h, gap * .8), cut = 1.02 - o.dark * .0062
  if (o.dark > 4) out.push(...hatch(t, w, h, A, gap, cut))
  if (o.dark > 45) out.push(...hatch(t, w, h, A, gap, cut + .14, gap / 2))
  return out
}
export function hatching(im: Gray, o: ArtOpts) {
  const { w, h } = im, d = tones(im, o), gap = Math.max(w, h) / (48 + o.detail * .62), t = blur(d, w, h, gap * .4), out: Line[] = []
  ;[[.3, -.8, 0], [.52, .74, 0], [.76, -.8, .5]].forEach(([th, a, f]) => out.push(...hatch(t, w, h, a + rad(o.angle), gap, th, gap * f)))
  return out.concat(sketchLines(im, { ...o, detail: 42, clean: Math.max(o.clean, 45) }, darkness(im, { ...o, dark: 50 }, .7)))
}
export function waves(im: Gray, o: ArtOpts) {
  const { w, h } = im, gap = h / Math.round(50 + o.detail * .8), d = blur(tones(im, o), w, h, gap * .25), out: Line[] = [], st = Math.max(.35, gap * .07)
  const a = rad(o.angle), c = Math.cos(a), s = Math.sin(a), R = (Math.abs(w * c) + Math.abs(h * s)) / 2, Q = (Math.abs(w * s) + Math.abs(h * c)) / 2, amp = gap * .62 * times(o.size) ** .6
  for (let q = -Q + gap / 2; q < Q; q += gap) {
    let ph = 0, run: Line = [], blank = 0
    const end = () => { if (run.length > 3) out.push(run); run = [] }
    for (let t = -R; t < R; t += st) {
      const x = w / 2 + t * c - q * s, y = h / 2 + t * s + q * c, X = Math.round(x), Y = Math.round(y)
      if (X < 0 || Y < 0 || X >= w || Y >= h) { end(); continue }
      const v = d[Y * w + X]
      if (v < .035) { if (++blank * st > gap * 1.5) { end(); continue } } else blank = 0
      ph += st / gap * (1.4 + 3.6 * v); const e = Math.sin(ph) * amp * v ** 1.25; run.push([x - e * s, y + e * c])
    }
    end()
  }
  return out
}
export function spiral(im: Gray, o: ArtOpts) {
  const { w, h } = im, turns = 38 + o.detail * .5, R = Math.min(w, h) / 2 - 1, gap = R / turns, d = blur(tones(im, o), w, h, gap * .3), p: Line = []
  let a = 0, ph = 0
  for (let r = gap * .3; r < R; r = gap * (.3 + a / (2 * Math.PI))) {
    const st = Math.max(.35, gap * .075), x0 = w / 2 + r * Math.cos(a), y0 = h / 2 + r * Math.sin(a), v = d[Math.min(h - 1, Math.max(0, Math.round(y0))) * w + Math.min(w - 1, Math.max(0, Math.round(x0)))]
    ph += st / gap * 3.9; const q = r + Math.sin(ph) * gap * .62 * times(o.size) ** .6 * v ** 1.3
    p.push([w / 2 + q * Math.cos(a), h / 2 + q * Math.sin(a)]); a += st / r
  }
  return [p]
}
export function single(im: Gray, o: ArtOpts) {
  // one path through all points (nearest neighbor + 2-opt)
  const s = stipple(im, tones(im, o), Math.round(2500 + o.detail * 90), 1.5, o.seed); if (!s) return []
  const { X, Y, N, C, f, gw, gh, bucket } = s
  const D = (a: number, b: number) => Math.hypot(X[a] - X[b], Y[a] - Y[b]), g = bucket(), left = g.map(c => new Set(c)), T: number[] = [0]
  left[Math.floor(Y[0] / C) * gw + Math.floor(X[0] / C)].delete(0)
  while (T.length < N) {
    const c = T[T.length - 1], cx = Math.floor(X[c] / C), cy = Math.floor(Y[c] / C); let b = -1, bd = Infinity
    for (let r = 0; r < Math.max(gw, gh) && (b < 0 || bd > (r - 1) * C); r++) for (let j = Math.max(0, cy - r); j <= Math.min(gh - 1, cy + r); j++) for (let i = Math.max(0, cx - r); i <= Math.min(gw - 1, cx + r); i++) {
      if (r && Math.max(Math.abs(i - cx), Math.abs(j - cy)) !== r) continue
      for (const q of left[j * gw + i]) { const e = D(c, q); if (e < bd) { bd = e; b = q } }
    }
    T.push(b); left[Math.min(gh - 1, Math.floor(Y[b] / C)) * gw + Math.min(gw - 1, Math.floor(X[b] / C))].delete(b)
  }
  const near = Array.from({ length: N }, (_, c) => { const cx = Math.floor(X[c] / C), cy = Math.floor(Y[c] / C), l: number[] = []; for (let j = Math.max(0, cy - 2); j <= Math.min(gh - 1, cy + 2); j++) for (let i = Math.max(0, cx - 2); i <= Math.min(gw - 1, cx + 2); i++) for (const q of g[j * gw + i]) if (q !== c) l.push(q); return l.sort((a, b) => D(c, a) - D(c, b)).slice(0, 9) })
  const P = new Int32Array(N); T.forEach((c, i) => { P[c] = i })
  const flip = (i: number, j: number) => { while (i < j) { const a = T[i], b = T[j]; T[i] = b; P[b] = i++; T[j] = a; P[a] = j-- } }
  for (let pass = 0, ch = true; ch && pass < 40; pass++) {
    ch = false
    for (let i = 0; i < N - 1; i++) {
      const a = T[i], b = T[i + 1], ab = D(a, b)
      for (const c of near[a]) { const ac = D(a, c); if (ac >= ab) break; const j = P[c]; if (j >= N - 1) continue; const e = T[j + 1]; if (ac + D(b, e) < ab + D(c, e) - 1e-6) { j > i ? flip(i + 1, j) : flip(j + 1, i); ch = true; break } }
      if (i > 0) { const z = T[i - 1], az = D(a, z); for (const c of near[a]) { const ac = D(a, c); if (ac >= az) break; const j = P[c]; if (j < 1) continue; const e = T[j - 1]; if (ac + D(z, e) < az + D(c, e) - 1e-6) { j > i ? flip(i, j - 1) : flip(j, i - 1); ch = true; break } } }
    }
  }
  // rounded path (Chaikin); the pen still lifts over a large gap
  const parts: Line[] = [[]]
  T.forEach((c, i) => { if (i && D(c, T[i - 1]) > C * 7) parts.push([]); parts[parts.length - 1].push([X[c] * f, Y[c] * f]) })
  return parts.filter(p => p.length > 3).map(round)
}
export function contours(im: Gray, o: ArtOpts) {
  const { w, h } = im, k = Math.max(w, h) / 900, d = blur(blur(darkness(im, o, .35), w, h, (6.5 - o.detail * .045) * k), w, h, 2 * k), n = Math.round(5 + o.detail * .09), out: Line[] = []
  for (let i = 0; i < n; i++) out.push(...iso(d, w, h, .1 + .84 * i / (n - 1), (20 + o.clean * 1.6) * k, 3))
  return out
}
export function drawing(im: Gray, o: ArtOpts) {
  const { w, h } = im, k = Math.max(w, h) / 900, n = w * h, g = Float32Array.from(im.d, v => o.invert ? 255 - v : v), s = blur(g, w, h, .8 * k), bg = box(s, w, h, Math.max(w, h) / 14), th = 4 + (100 - o.detail) * .5, m = new Uint8Array(n)
  for (let i = 0; i < n; i++) m[i] = s[i] < bg[i] - th || s[i] < 45 ? 1 : 0
  return trace(m, w, h, Math.round((4 + o.clean * .4) * k), 3)
}
export function outline(im: Gray, o: ArtOpts) {
  const { w, h } = im, k = Math.max(w, h) / 900, g = Float32Array.from(im.d, v => (o.invert ? v : 255 - v) / 255), H = new Float64Array(256); for (const v of g) H[Math.round(v * 255)]++
  let tot = 0, sum = 0; H.forEach((v, i) => { tot += v; sum += v * i })                                       // Otsu threshold
  let wb = 0, sb = 0, best = -1, T = 128; for (let i = 0; i < 255; i++) { wb += H[i]; sb += H[i] * i; const wf = tot - wb; if (!wb || !wf) continue; const v = wb * wf * (sb / wb - (sum - sb) / wf) ** 2; if (v > best) { best = v; T = i } }
  const lv = Math.min(.95, Math.max(.05, T / 255 + (50 - o.detail) / 180)), d = blur(g, w, h, .9 * k), out = iso(d, w, h, lv, (10 + o.clean) * k, 2)
  if (o.dark > 60) out.push(...hatch(d, w, h, -.8 + rad(o.angle), Math.max(w, h) / 120 * times(o.size), lv + .12))
  return out
}
