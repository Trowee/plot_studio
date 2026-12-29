import type { Line, Pt } from './geo'

export interface Gray { w: number; h: number; d: Float32Array }           // 0 crno, 255 belo
export type StyleId = 'skica' | 'srafura' | 'talasi' | 'spirala' | 'linija' | 'konture' | 'crtez' | 'obris'
export interface ArtOpts { detail: number; dark: number; clean: number; fade: number; invert: boolean }
export const STYLES: { id: StyleId; name: string; hint: string; photo: boolean }[] = [
  { id: 'skica', name: 'Skica', hint: 'Kao rukom, za ljude i životinje', photo: true },
  { id: 'srafura', name: 'Šrafura', hint: 'Senke od ukrštenih linija', photo: true },
  { id: 'talasi', name: 'Talasi', hint: 'Fotografija od talasastih linija', photo: true },
  { id: 'spirala', name: 'Spirala', hint: 'Jedna spirala od sredine', photo: true },
  { id: 'linija', name: 'Jedna linija', hint: 'Ceo crtež bez podizanja olovke', photo: true },
  { id: 'konture', name: 'Konture', hint: 'Slojevi kao na mapi', photo: true },
  { id: 'crtez', name: 'Crtež', hint: 'Za već nacrtano: skica, potpis, lineart', photo: false },
  { id: 'obris', name: 'Obris', hint: 'Ivice logoa i punih oblika', photo: false },
]
export const PRESET: ArtOpts = { detail: 55, dark: 50, clean: 35, fade: 0, invert: false }

// ---------------------------------------------------------------- slika
function box(g: Float32Array, w: number, h: number, r: number) {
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
const blur = (g: Float32Array, w: number, h: number, sig: number) => { if (sig < .3) return g; const r = Math.max(1, Math.round(sig * .9)); return box(box(g, w, h, r), w, h, r) }

/** Tamnoća 0..1: razvučen kontrast, izvučene lokalne razlike, po želji izbledele ivice. */
function darkness(im: Gray, o: ArtOpts, local = .55) {
  const { w, h } = im, n = w * h, d = new Float32Array(n), sm = Float32Array.from({ length: Math.ceil(n / 5) }, (_, i) => im.d[i * 5]).sort()
  const lo = sm[Math.floor(sm.length * .015)], hi = sm[Math.floor(sm.length * .97)], k = 1 / Math.max(20, hi - lo)
  for (let i = 0; i < n; i++) { const v = Math.min(1, Math.max(0, (im.d[i] - lo) * k)); d[i] = o.invert ? v : 1 - v }
  const wide = box(box(d, w, h, Math.max(w, h) / 9), w, h, Math.max(w, h) / 9), gam = 2 ** ((50 - o.dark) / 32)
  for (let i = 0; i < n; i++) d[i] = Math.min(1, Math.max(0, d[i] + (d[i] - wide[i]) * local)) ** gam
  return fade(d, w, h, o.fade)
}
/** Tonovi za stilove koji slikaju senkom: lice ostaje čitljivo i pored tamne odeće. */
function tones(im: Gray, o: ArtOpts) { const d = darkness(im, { ...o, fade: 0 }, 1); for (let i = 0; i < d.length; i++) d[i] = Math.max(0, d[i] - .06) * 1.06 * (1 - .22 * d[i]); return fade(d, im.w, im.h, o.fade) }
function fade(d: Float32Array, w: number, h: number, f: number) {
  if (f <= 0) return d
  const e = 1.35 - f / 100 * .75
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const r = Math.hypot((x / w - .5) * 2, (y / h - .5) * 2), t = Math.min(1, Math.max(0, (e - r) / .3)); d[y * w + x] *= t * t * (3 - 2 * t) }
  return d
}

// ---------------------------------------------------------------- iz crno-belog u linije
function thin(m: Uint8Array, w: number, h: number) {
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
interface Seg { p: number[]; dead?: boolean }
/** Skelet -> linije. Na raskrsnicama spaja delove koji idu pravo, pa potez ostaje ceo. */
function trace(m: Uint8Array, w: number, h: number, minLen: number, smooth = 3): Line[] {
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
function soften(p: Line, n: number): Line {
  const ring = p.length > 8 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 1.5, N = p.length
  for (let k = 0; k < n; k++) p = p.map((a, i) => {
    if (!ring && (i === 0 || i === N - 1)) return a
    const b = p[i ? i - 1 : N - 2], c = p[i < N - 1 ? i + 1 : 1]
    return [(b[0] + 2 * a[0] + c[0]) / 4, (b[1] + 2 * a[1] + c[1]) / 4] as Pt
  })
  return p
}

/** Koherentne linije (Kang): razlika Gausa preko ivice, pa sabiranje duž nje. Daje duge, mirne poteze. */
function flowLines(g: Float32Array, w: number, h: number, sig: number) {
  const n = w * h, s = blur(g, w, h, 1), xx = new Float32Array(n), xy = new Float32Array(n), yy = new Float32Array(n)
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, gx = s[i - w + 1] + 2 * s[i + 1] + s[i + w + 1] - s[i - w - 1] - 2 * s[i - 1] - s[i + w - 1], gy = s[i + w - 1] + 2 * s[i + w] + s[i + w + 1] - s[i - w - 1] - 2 * s[i - w] - s[i - w + 1]
    xx[i] = gx * gx; xy[i] = gx * gy; yy[i] = gy * gy
  }
  const a = blur(xx, w, h, 3.2), b = blur(xy, w, h, 3.2), c = blur(yy, w, h, 3.2), tx = new Float32Array(n), ty = new Float32Array(n)
  for (let i = 0; i < n; i++) { const t = .5 * Math.atan2(2 * b[i], a[i] - c[i]); tx[i] = -Math.sin(t); ty[i] = Math.cos(t) }        // duž ivice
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
  return out                                                                                                    // pozitivno = tamna linija (g je tamnoća)
}
/** Prag sa histerezisom: slabija linija ostaje samo ako se nastavlja na jaku. */
function hyster(v: Float32Array, w: number, h: number, hi: number, lo: number) {
  const m = new Uint8Array(w * h), st: number[] = []
  for (let i = 0; i < v.length; i++) if (v[i] > hi) { m[i] = 1; st.push(i) }
  while (st.length) { const i = st.pop()!, x = i % w; if (!x || x === w - 1) continue; for (const j of [i - w - 1, i - w, i - w + 1, i - 1, i + 1, i + w - 1, i + w, i + w + 1]) if (j >= 0 && j < v.length && !m[j] && v[j] > lo) { m[j] = 1; st.push(j) } }
  return m
}
/** Paralelne linije pod uglom, samo tamo gde je tamnije od praga. Blago talasaju da ne deluju mašinski. */
function hatch(d: Float32Array, w: number, h: number, ang: number, gap: number, th: number, off = 0): Line[] {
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
/** Linije istog nivoa (marching squares), spojene u duge krive. */
function iso(d: Float32Array, w: number, h: number, lv: number, minLen: number, smooth: number): Line[] {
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
    // izbaci deo koji ide samo ivicom slike
    let run: Line = []; const edge = (q: Pt) => q[0] < 1.2 || q[1] < 1.2 || q[0] > w - 2.2 || q[1] > h - 2.2
    for (const q of soften(p, smooth)) if (edge(q)) { if (run.length > 3) out.push(run); run = [] } else run.push(q)
    if (run.length > 3) out.push(run)
  }
  return out
}

// ---------------------------------------------------------------- stilovi
function sketchLines(im: Gray, o: ArtOpts, d: Float32Array) {
  const { w, h } = im, k = Math.max(w, h) / 900, soft = blur(d, w, h, 1.1 * k), v = flowLines(soft, w, h, 1.5 * k)
  const hi = .05 * 2 ** ((50 - o.detail) / 21), m = hyster(v, w, h, hi, hi * .36)
  return trace(m, w, h, Math.round((8 + o.clean * .62) * k), 4)
}
function skica(im: Gray, o: ArtOpts) {
  const { w, h } = im, d = darkness(im, { ...o, dark: 50 }, .7), out = sketchLines(im, o, d), gap = Math.max(w, h) / 104
  const t = blur(darkness(im, { ...o, dark: 50 }, .1), w, h, gap * .8), cut = 1.02 - o.dark * .0062
  if (o.dark > 4) out.push(...hatch(t, w, h, -.82, gap, cut))
  if (o.dark > 45) out.push(...hatch(t, w, h, -.82, gap, cut + .14, gap / 2))
  return out
}
function srafura(im: Gray, o: ArtOpts) {
  const { w, h } = im, d = tones(im, o), gap = Math.max(w, h) / (48 + o.detail * .62), t = blur(d, w, h, gap * .4), out: Line[] = []
  ;[[.3, -.8, 0], [.52, .74, 0], [.76, -.8, .5]].forEach(([th, a, f]) => out.push(...hatch(t, w, h, a, gap, th, gap * f)))
  return out.concat(sketchLines(im, { ...o, detail: 42, clean: Math.max(o.clean, 45) }, darkness(im, { ...o, dark: 50 }, .7)))
}
function talasi(im: Gray, o: ArtOpts) {
  const { w, h } = im, rows = Math.round(50 + o.detail * .8), gap = h / rows, d = blur(tones(im, o), w, h, gap * .25), out: Line[] = [], st = Math.max(.35, gap * .07)
  for (let r = 0; r < rows; r++) {
    const y = (r + .5) * gap, k = Math.min(h - 1, Math.round(y)) * w; let ph = 0, run: Line = [], blank = 0
    for (let x = 0; x < w; x += st) {
      const v = d[k + Math.min(w - 1, Math.round(x))]
      if (v < .035) { if (++blank * st > gap * 1.5) { if (run.length > 3) out.push(run); run = []; continue } } else blank = 0
      ph += st / gap * (1.4 + 3.6 * v); run.push([x, y + Math.sin(ph) * gap * .62 * v ** 1.25])
    }
    if (run.length > 3) out.push(run)
  }
  return out
}
function spirala(im: Gray, o: ArtOpts) {
  const { w, h } = im, turns = 38 + o.detail * .5, R = Math.min(w, h) / 2 - 1, gap = R / turns, d = blur(tones(im, o), w, h, gap * .3), p: Line = []
  let a = 0, ph = 0
  for (let r = gap * .3; r < R; r = gap * (.3 + a / (2 * Math.PI))) {
    const st = Math.max(.35, gap * .075), x0 = w / 2 + r * Math.cos(a), y0 = h / 2 + r * Math.sin(a), v = d[Math.min(h - 1, Math.max(0, Math.round(y0))) * w + Math.min(w - 1, Math.max(0, Math.round(x0)))]
    ph += st / gap * 3.9; const q = r + Math.sin(ph) * gap * .62 * v ** 1.3
    p.push([w / 2 + q * Math.cos(a), h / 2 + q * Math.sin(a)]); a += st / r
  }
  return [p]
}
function linija(im: Gray, o: ArtOpts) {
  // tačke raspoređene po tamnoći (Lojd), pa jedan put kroz sve (najbliži sused + 2-opt)
  const f = Math.max(1, Math.max(im.w, im.h) / 420), w = Math.floor(im.w / f), h = Math.floor(im.h / f), src = tones(im, o), d = new Float32Array(w * h)
  const sm = blur(src, im.w, im.h, f * .5); let tot = 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = sm[Math.min(im.h - 1, Math.round(y * f)) * im.w + Math.min(im.w - 1, Math.round(x * f))]; tot += d[y * w + x] = v < .06 ? 0 : v ** 1.5 }
  if (tot < 1) return []
  let seed = 12345; const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647
  const N = Math.round(2500 + o.detail * 90), X = new Float32Array(N), Y = new Float32Array(N)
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
  // zaobljen put (Čajkin); preko velike praznine se olovka ipak podigne
  const parts: Line[] = [[]]
  T.forEach((c, i) => { if (i && D(c, T[i - 1]) > C * 7) parts.push([]); parts[parts.length - 1].push([X[c] * f, Y[c] * f]) })
  return parts.filter(p => p.length > 3).map(round)
}
function round(p: Line): Line {
  for (let k = 0; k < 2; k++) { const q: Line = [p[0]]; for (let i = 0; i < p.length - 1; i++) { const a = p[i], b = p[i + 1]; q.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]) } q.push(p[p.length - 1]); p = q }
  return p
}
function konture(im: Gray, o: ArtOpts) {
  const { w, h } = im, k = Math.max(w, h) / 900, d = blur(blur(darkness(im, o, .35), w, h, (6.5 - o.detail * .045) * k), w, h, 2 * k), n = Math.round(5 + o.detail * .09), out: Line[] = []
  for (let i = 0; i < n; i++) out.push(...iso(d, w, h, .1 + .84 * i / (n - 1), (20 + o.clean * 1.6) * k, 3))
  return out
}
function crtez(im: Gray, o: ArtOpts) {
  const { w, h } = im, k = Math.max(w, h) / 900, n = w * h, g = Float32Array.from(im.d, v => o.invert ? 255 - v : v), s = blur(g, w, h, .8 * k), bg = box(s, w, h, Math.max(w, h) / 14), th = 4 + (100 - o.detail) * .5, m = new Uint8Array(n)
  for (let i = 0; i < n; i++) m[i] = s[i] < bg[i] - th || s[i] < 45 ? 1 : 0
  return trace(m, w, h, Math.round((4 + o.clean * .4) * k), 3)
}
function obris(im: Gray, o: ArtOpts) {
  const { w, h } = im, k = Math.max(w, h) / 900, g = Float32Array.from(im.d, v => (o.invert ? v : 255 - v) / 255), H = new Float64Array(256); for (const v of g) H[Math.round(v * 255)]++
  let tot = 0, sum = 0; H.forEach((v, i) => { tot += v; sum += v * i })                                       // Ocu prag
  let wb = 0, sb = 0, best = -1, T = 128; for (let i = 0; i < 255; i++) { wb += H[i]; sb += H[i] * i; const wf = tot - wb; if (!wb || !wf) continue; const v = wb * wf * (sb / wb - (sum - sb) / wf) ** 2; if (v > best) { best = v; T = i } }
  const lv = Math.min(.95, Math.max(.05, T / 255 + (50 - o.detail) / 180)), d = blur(g, w, h, .9 * k), out = iso(d, w, h, lv, (10 + o.clean) * k, 2)
  if (o.dark > 60) out.push(...hatch(d, w, h, -.8, Math.max(w, h) / 120, lv + .12))
  return out
}
const MAKE: Record<StyleId, (im: Gray, o: ArtOpts) => Line[]> = { skica, srafura, talasi, spirala, linija, konture, crtez, obris }
export const makeArt = (id: StyleId, im: Gray, o: ArtOpts): Line[] => MAKE[id](im, o).map(l => l.map(p => [Math.round(p[0] * 20) / 20, Math.round(p[1] * 20) / 20] as Pt))

/** Fotografija ima mnogo srednjih tonova; crtež i logo nemaju. */
export function guessPhoto(im: Gray) {
  let mid = 0, n = 0; const s = blur(im.d, im.w, im.h, 2)
  for (let i = 0; i < s.length; i += 5) { n++; if (s[i] > 60 && s[i] < 205) mid++ }
  return mid / n > .3
}
