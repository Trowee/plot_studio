import type { Line, Pt } from './geo'
import { sketchLines } from './classic'
import { portrait } from './more'
import { blur, darkness, hatch, iso, rng, tangent, times, rad, type ArtOpts, type Gray } from './raster'

/**
 * "Best mix": clean outlines, hair by hair for beard, brows and head, hatching only in the shadow and a lot of white.
 * It needs a cut-out person (mask) and face points (face, MediaPipe Face Mesh). Without them it is a plain Portrait.
 * The proportions come from a hand-made portrait: the face is 246 wide, the eyes are at 222, the chin at about 440.
 */
const O = {
  eyeL: [[33, 246, 161, 160, 159, 158, 157, 173, 133], [33, 7, 163, 144, 145, 153, 154, 155, 133]], eyeR: [[362, 398, 384, 385, 386, 387, 388, 466, 263], [362, 382, 381, 380, 374, 373, 390, 249, 263]],
  foldL: [247, 30, 29, 27, 28, 56], foldR: [286, 258, 257, 259, 260, 467], irisL: [468, 469, 470, 471, 472], irisR: [473, 474, 475, 476, 477],
  browL: [[70, 63, 105, 66, 107], [46, 53, 52, 65, 55]], browR: [[300, 293, 334, 296, 336], [276, 283, 282, 295, 285]],
  lipTop: [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291], lipLow: [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291], inTop: [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308], inLow: [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308],
  nose: [129, 64, 98, 97, 2, 326, 327, 294, 358],
  jaw: [234, 93, 132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361, 323, 454], top: [356, 389, 251, 284, 332, 297, 338, 10, 109, 67, 103, 54, 21, 162, 127],
  cheeks: [454, 411, 426, 327, 2, 98, 206, 187, 234],
}
/** Smooth curve through points (Catmull-Rom). */
function curve(p: Line, step: number, ring = false): Line {
  const n = p.length, at = (i: number) => ring ? p[(i + n) % n] : p[Math.min(n - 1, Math.max(0, i))], o: Line = []
  for (let i = 0; i < (ring ? n : n - 1); i++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2), m = Math.max(1, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step))
    for (let k = 0; k < m; k++) { const t = k / m, f = (q: 0 | 1) => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3); o.push([f(0), f(1)]) }
  }
  o.push(at(ring ? 0 : n - 1)); return o
}
function fill(p: Line, w: number, h: number): Float32Array {
  const o = new Float32Array(w * h); let y0 = h, y1 = 0; for (const [, y] of p) { y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(h - 1, Math.ceil(y1)); y++) {
    const xs: number[] = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; if (a[1] <= y !== b[1] <= y) xs.push(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0])) }
    xs.sort((a, b) => a - b); for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.max(0, Math.ceil(xs[i])); x <= Math.min(w - 1, xs[i + 1]); x++) o[y * w + x] = 1
  }
  return o
}
const inside = (p: Line, x: number, y: number) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c }
const len = (l: Line) => { let s = 0; for (let i = 1; i < l.length; i++) s += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); return s }
const cl = (v: number) => Math.min(1, Math.max(0, v))
/** The parts of a line where the condition holds. */
function keep(L: Line[], ok: (x: number, y: number) => boolean, min: number): Line[] {
  const out: Line[] = []
  for (const l of L) { let run: Line = []; const end = () => { if (run.length > 1 && len(run) >= min) out.push(run); run = [] }; for (const p of l) if (ok(p[0], p[1])) run.push(p); else end(); end() }
  return out
}

export function bestmix(im: Gray, o: ArtOpts): Line[] {
  const { w, h, face: F, mask: M } = im
  if (!F || !M || F.length < 478) return portrait(im, o)
  const n = w * h, P = (a: number[]): Line => a.map(i => F[i]), mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const K = Math.max(.35, Math.max(Math.hypot(F[454][0] - F[234][0], F[454][1] - F[234][1]), Math.hypot(F[10][0] - F[152][0], F[10][1] - F[152][1]) * .8) / 246), e = mid(F[33], F[263]), ax = Math.atan2(F[263][1] - F[33][1], F[263][0] - F[33][0]), ca = Math.cos(ax), sa = Math.sin(ax), c0 = mid(F[234], F[454])
  const fx = (x: number, y: number) => 160 + ((x - c0[0]) * ca + (y - c0[1]) * sa) / K, fy = (x: number, y: number) => 222 + (-(x - e[0]) * sa + (y - e[1]) * ca) / K
  const px = (x: number, y: number) => Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x)))
  // tone: reflectance without large shadows, plus a little of the real light
  const oval = curve(P([...O.jaw, ...O.top]), 3 * K, true), A = fill(oval, w, h), on: number[] = []; for (let i = 0; i < n; i += 3) if (A[i] && M[i] > .5) on.push(im.d[i]); on.sort((a, b) => a - b)
  if (on.length < 50) return portrait(im, o)
  const L92 = Math.max(20, on[Math.floor(on.length * .92)]), g = Float32Array.from(im.d, v => o.invert ? 255 - v : v), top = o.invert ? 255 - on[Math.floor(on.length * .08)] : L92
  const a1 = blur(g.map((v, i) => v * M[i]), w, h, 52 * K), a2 = blur(M, w, h, 52 * K); let T: Float32Array = g.map((v, i) => Math.min(1.4, v / Math.max(25, a1[i] / Math.max(.02, a2[i]))) ** .72 * Math.min(1.1, Math.max(.05, v / Math.max(20, top))) ** .38)
  T = blur(T, w, h, 1.1 * K); const q: number[] = []; for (let i = 0; i < n; i += 3) if (A[i] && M[i] > .5) q.push(T[i]); q.sort((a, b) => a - b)
  const p80 = q[Math.floor(q.length * .8)] || 1, s1 = blur(T, w, h, .7 * K), s2 = blur(T, w, h, 6.8 * K), D = T.map((v, i) => 1 - (v / p80 + .9 * (s1[i] - s2[i]) / p80)), sh = (o.dark - 50) / 180
  // zones: brows, beard, hair, skin, clothes
  const chin = fy(F[152][0], F[152][1]), brows = [O.browL, O.browR].map(b => { const t = P(b[0]), d = P(b[1]), out = (l: Line, s: number) => l.map(p => [p[0] + sa * s * 2 * K, p[1] - ca * s * 2 * K] as Pt); return curve([...out(t, 1), ...out(d, -1).reverse()], 2 * K, true) })
  const B = brows.map(b => fill(b, w, h)), lips = curve([...P(O.lipTop), ...P(O.lipLow).slice(1, -1).reverse()], 2 * K, true), lip = fill(lips, w, h)
  const low = P(O.jaw).map(p => { const y = fy(p[0], p[1]), k = 9 * K * cl((y - 290) / 60), dx = p[0] - F[1][0], dy = p[1] - F[1][1], r = Math.hypot(dx, dy) || 1; return [p[0] + dx / r * k, p[1] + dy / r * k] as Pt }), bz = fill([...curve(low, 3 * K), ...curve(P(O.cheeks), 3 * K)], w, h)
  const f1 = blur(g, w, h, 1.1 * K), f2 = blur(g, w, h, 4 * K), tex = blur(f1.map((v, i) => Math.min(18, Math.abs(v - f2[i])) / top), w, h, 9 * K), dk = blur(D, w, h, 7 * K), H = new Float32Array(n)
  for (let i = 0; i < n; i++) H[i] = cl((tex[i] * (.3 + Math.max(0, dk[i])) - .0065) / .008)
  let bn = 0, bh = 0, hs = 0, hn = 0, tone = 0
  for (let i = 0; i < n; i++) if (bz[i] && !lip[i] && M[i] > .5) { const y = fy(i % w, i / w | 0), x = Math.abs(fx(i % w, i / w | 0) - 160); if (y > 345 && y < chin - 6 || x < 50 && y < 350) { bn++; bh += H[i]; tone += D[i] } }
  const beard = bn > 0 && bh / bn > .3 && tone / bn > .16                                      // the shadow under the lip is not a beard
  // a head without hair is roughly an ellipse; dark outside it is hair only when the head has some too, otherwise it is a hood or a jacket
  const skull = (X: number, Y: number) => ((X - 160) / 131) ** 2 + ((Y - 165) / 158) ** 2 < 1
  const hair = new Uint8Array(n), st: number[] = []
  for (let i = 0; i < n; i++) { if (M[i] < .6) continue; const x = i % w, y = i / w | 0, Y = fy(x, y); if (Y < 112 && (!A[i] || Y < 96) && skull(fx(x, y), Y) && !B[0][i] && !B[1][i]) { hs += Math.max(0, dk[i]); hn++; if (dk[i] > .4) { hair[i] = 1; st.push(i) } } }
  const thick = hn ? cl((hs / hn - .22) / .3) : 0, bald = thick < .35
  while (st.length) { const i = st.pop()!; for (const j of [i - 1, i + 1, i - w, i + w]) if (j > 0 && j < n && !hair[j] && M[j] > .6 && dk[j] > .4 && !B[0][j] && !B[1][j] && fy(j % w, j / w | 0) < (A[j] ? 150 : chin - 40) && (!bald || skull(fx(j % w, j / w | 0), fy(j % w, j / w | 0)))) { hair[j] = 1; st.push(j) } }
  const skin = new Float32Array(n), cloth = new Float32Array(n), hz = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    if (M[i] < .55) continue; const x = i % w, y = i / w | 0, X = fx(x, y), Y = fy(x, y)
    if (B[0][i] || B[1][i] || beard && bz[i] && !lip[i]) continue
    const sk = skull(X, Y); if (hair[i] || (Y < 118 && !A[i] || Y < 104) && (!bald || sk)) { hz[i] = 1; continue }
    if (A[i] || sk && Y < 300 || Math.abs(X - 160) < 158 && Y > 180 && Y < 290 && dk[i] < .5 || dk[i] < .22) skin[i] = D[i] * (Y < 172 ? cl((Y - 104) / 68) ** 1.5 : 1); else cloth[i] = Math.max(0, dk[i]) + .001
  }
  const out: Line[] = [], put = (l: Line[], m: number) => { for (const x of l) if (len(x) >= m * K) out.push(x) }, p = 1.65 * K * times(o.size), ang = rad(-52 + o.angle), zone = (z: Float32Array) => (x: number, y: number) => z[px(x, y)] > 0
  // shadows on the skin: three densities, then crossed in the darkest part
  put(hatch(blur(skin, w, h, 2.2 * K).map((v, i) => skin[i] ? v : 0), w, h, ang, 4 * p, .17 - sh * .6), 9); put(hatch(skin, w, h, ang, 4 * p, .3 - sh, 2 * p), 5); put(hatch(skin, w, h, ang, 2 * p, .46 - sh, p), 4); put(hatch(skin, w, h, ang + 1.4, 1.16 * p, .63 - sh), 4)
  put(hatch(cloth, w, h, ang, 2.8 * p, .34 - sh), 6)
  // hairs
  const R = rng(o.seed), { tx, ty, coh } = tangent(f1, w, h, 6 * K), dense = times(o.detail + 5) ** .5
  const strokes = (ok: (i: number) => boolean, step: number, ln: number, dir: (x: number, y: number, i: number) => number, f: (i: number) => number) => {
    const s = step * K / dense
    for (let y = s / 2; y < h; y += s) for (let x = s / 2; x < w; x += s) {
      const X = x + (R() - .5) * .9 * s, Y = y + (R() - .5) * .9 * s, i = px(X, Y); if (!ok(i) || R() > f(i)) continue
      const a = dir(X, Y, i) + (R() - .5) * .32, l = ln * K * (.7 + .55 * R()), c = (R() - .5) * .2 * l, dx = Math.cos(a) * l / 2, dy = Math.sin(a) * l / 2
      out.push(curve([[X - dx, Y - dy], [X - dy * 2 * c / l, Y + dx * 2 * c / l], [X + dx, Y + dy]], 2 * K))
    }
  }
  const ramp = (a: number, b: number) => (i: number) => cl((D[i] - a + sh) / (b - a)), mouth = fy(...mid(F[61], F[291]))
  if (beard) strokes(i => bz[i] > 0 && !lip[i] && M[i] > .5, 3.75, 7, (x, y) => { const X = fx(x, y) - 160; return ax + rad(90 + (fy(x, y) < mouth - 2 && Math.abs(X) < 85 ? -X * .62 : -X * .3)) }, i => ramp(-.1, .62)(i) * cl(.25 + H[i]))
  B.forEach((b, k) => { const c = P((k ? O.browR : O.browL)[0]).map((t, i) => mid(t, F[(k ? O.browR : O.browL)[1][i]])); strokes(i => b[i] > 0, 2.7, 8, (x, y) => { let j = 0, d = 1e9; for (let i = 0; i < 4; i++) { const m = mid(c[i], c[i + 1]), q = Math.hypot(m[0] - x, m[1] - y); if (q < d) { d = q; j = i } } return Math.atan2(c[j + 1][1] - c[j][1], c[j + 1][0] - c[j][0]) + (k ? .22 : -.22) }, i => cl(.12 + ramp(.05, .6)(i))) })
  const crown: Pt = [c0[0] + (150 - 222) * K * -sa, e[1] + (150 - 222) * K * ca]
  strokes(i => hz[i] > 0 && M[i] > .8, 4.5 - .5 * thick, 4.4 + 12 * thick, (x, y, i) => thick > .35 && coh[i] > .12 ? Math.atan2(ty[i], tx[i]) : Math.atan2(y - crown[1], x - crown[0]), i => ramp(0, .55)(i) * (1 - .35 * thick))
  // outline of the person; the bottom edge of the image is not an outline
  const edge = iso(blur(M, w, h, 2.5 * K), w, h, .5, 30 * K, 12), m = 4 * K, far = keep(edge, (x, y) => x > m && y > m && x < w - m && y < h - m, 12 * K); out.push(...far)
  // eyes
  const taken: Line[] = [], line = (l: Line, r = 1) => { const c = curve(l, 1.5 * K); for (let i = 0; i < r; i++) out.push(c.slice(i > 1 ? 2 : 0, i > 1 ? -2 : undefined).map(p => [p[0] - sa * i * .9 * K, p[1] + ca * i * .9 * K] as Pt)); taken.push(c); return c }
  const eye = ([u, l]: number[][], ir: number[], fold: number[]) => {
    const up = line(P(u), 3), lo = line(P(l)), wd = Math.hypot(F[u[0]][0] - F[u[8]][0], F[u[0]][1] - F[u[8]][1]), open = Math.hypot(F[u[4]][0] - F[l[4]][0], F[u[4]][1] - F[l[4]][1]) / wd; line(P(fold)); if (open < .11) return
    const c = F[ir[0]], r = ir.slice(1).reduce((s, i) => s + Math.hypot(F[i][0] - c[0], F[i][1] - c[1]), 0) / 4, E = [...up, ...lo.slice().reverse()], hl: Pt = [c[0] - r * .45, c[1] - r * .3]
    let dark = 0, m = 0; for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y < r * r && inside(E, c[0] + x, c[1] + y)) { dark += D[px(c[0] + x, c[1] + y)]; m++ }
    const light = m > 0 && dark / m < .42, see = (x: number, y: number) => inside(E, x, y) && Math.hypot(x - hl[0], y - hl[1]) > r * .2, ring = (q: number): Line => Array.from({ length: 41 }, (_, i) => [c[0] + q * Math.cos(i * Math.PI / 20), c[1] + q * Math.sin(i * Math.PI / 20)] as Pt)
    for (let q = r, i = 0; q > .5 * K; q -= (light && q > r * .5 ? 2.6 : 1) * K * (i++ ? 1 : .8)) out.push(...keep([ring(q)], see, 1.2 * K))
  }
  eye(O.eyeL, O.irisL, O.foldL); eye(O.eyeR, O.irisR, O.foldR)
  // nose and lips
  line(P(O.nose)); const gap = Math.hypot(F[13][0] - F[14][0], F[13][1] - F[14][1]); line(P(O.inTop), 2); if (gap > 4 * K) line(P(O.inLow)); line(P(O.lipLow).slice(2, -2)); if (!beard) line(P(O.lipTop))
  const jaw = P(O.jaw); if (beard) { line(jaw.slice(0, 4)); line(jaw.slice(-4)) } else line(jaw)
  // everything else that is a clear line in the photo: ears, glasses, collar, folds
  const near = new Uint8Array(n), r = Math.ceil(5 * K); for (const l of [...taken, ...far]) for (const [x, y] of l) for (let j = -r; j <= r; j += 1) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r) near[px(x + i, y + j)] = 1
  const sk = sketchLines(im, { ...o, detail: o.detail - 10, clean: Math.min(100, o.clean + 25) }, darkness(im, { ...o, dark: 50 }, .7)), ok = (x: number, y: number) => { const i = px(x, y); return M[i] > .7 && !near[i] && !hz[i] && !B[0][i] && !B[1][i] && !(beard && bz[i]) }
  put(keep(sk, (x, y) => ok(x, y) && zone(cloth)(x, y), 26 * K), 26); put(keep(sk, (x, y) => ok(x, y) && !zone(cloth)(x, y), 0), 15 + 25 * (1 - o.detail / 100))
  return out
}
