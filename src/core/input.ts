import { t } from './i18n'
import { makeArt, PRESET, type Gray } from './art'
import { bbox, dist, type Line, type Pt } from './geo'
import { canWrite, writeLine } from './strokes'

export function toGray(cv: HTMLCanvasElement): Gray {
  const { width: w, height: h } = cv, p = cv.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data, d = new Float32Array(w * h)
  for (let i = 0; i < d.length; i++) { const a = p[i * 4 + 3] / 255; d[i] = 255 * (1 - a) + a * (.299 * p[i * 4] + .587 * p[i * 4 + 1] + .114 * p[i * 4 + 2]) }
  return { w, h, d }
}
/** Part of the image in pixels and the size of the drawing made from it. */
export function part(im: ImageBitmap, crop: [number, number, number, number], max: number) {
  const sx = crop[0] * im.width, sy = crop[1] * im.height, sw = Math.max(8, (crop[2] - crop[0]) * im.width), sh = Math.max(8, (crop[3] - crop[1]) * im.height), k = max / Math.max(sw, sh)
  return { sx, sy, sw, sh, k, w: Math.max(8, Math.round(sw * k)), h: Math.max(8, Math.round(sh * k)) }
}
/** crop is 0..1 relative to the image */
export function grayOf(im: ImageBitmap, crop: [number, number, number, number], max: number): Gray {
  const { sx, sy, sw, sh, w, h } = part(im, crop, max), cv = document.createElement('canvas'); cv.width = w; cv.height = h
  const c = cv.getContext('2d', { willReadFrequently: true })!; c.imageSmoothingQuality = 'high'; c.drawImage(im, sx, sy, sw, sh, 0, 0, cv.width, cv.height)
  return toGray(cv)
}
/** Cut-out person: the background becomes the lightest tone of the person, so white does not darken the face. */
export function soloGray(im: ImageBitmap, crop: [number, number, number, number], max: number, invert: boolean, face?: Pt[]): Gray {
  const { sx, sy, sw, sh, w, h } = part(im, crop, max), cv = document.createElement('canvas'); cv.width = w; cv.height = h
  const c = cv.getContext('2d', { willReadFrequently: true })!; c.imageSmoothingQuality = 'high'; c.drawImage(im, sx, sy, sw, sh, 0, 0, w, h)
  const p = c.getImageData(0, 0, w, h).data, d = new Float32Array(w * h), lum = (i: number) => .299 * p[i] + .587 * p[i + 1] + .114 * p[i + 2], on: number[] = []
  for (let i = 0; i < p.length; i += 12) if (p[i + 3] > 200) on.push(lum(i))
  on.sort((a, b) => a - b)
  const mask = new Float32Array(w * h), lo = on[Math.floor(on.length * .02)] ?? 0, hi = on[Math.floor(on.length * .97)] ?? 255, bg = invert ? lo : hi
  for (let i = 0; i < d.length; i++) { const a = mask[i] = p[i * 4 + 3] / 255; d[i] = bg * (1 - a) + a * Math.min(hi, Math.max(lo, lum(i * 4))) }
  return { w, h, d, mask, face: face?.map(([x, y]) => [(x - crop[0]) / (crop[2] - crop[0]) * w, (y - crop[1]) / (crop[3] - crop[1]) * h] as Pt) }
}
export type FontId = 'single' | 'plain' | 'script' | 'book' | 'comic' | 'typewriter' | 'bold' | 'custom'
export type TextWay = 'single' | 'outline' | 'solid'
export const FONTS: { id: FontId; name: string; css: string; w: number; way: TextWay }[] = [
  { id: 'single', name: 'Plotter', css: '"Geist Variable", sans-serif', w: 300, way: 'single' },
  { id: 'script', name: 'Handwriting', css: '"Segoe Script", "Dancing Script", cursive', w: 400, way: 'single' },
  { id: 'plain', name: 'Plain', css: '"Geist Variable", sans-serif', w: 300, way: 'single' },
  { id: 'book', name: 'Book', css: 'Georgia, "Noto Serif", serif', w: 400, way: 'outline' },
  { id: 'comic', name: 'Comic', css: '"Comic Sans MS", "Comic Neue", casual, cursive', w: 400, way: 'single' },
  { id: 'typewriter', name: 'Typewriter', css: '"Courier New", "Cutive Mono", monospace', w: 400, way: 'single' },
  { id: 'bold', name: 'Bold', css: 'Impact, "Arial Black", "Roboto Condensed", sans-serif', w: 900, way: 'outline' },
]
export interface TextOpts { t: string; font: FontId; way: TextWay; align: 'left' | 'center' | 'right'; gap: number; lead: number; slant: number; arc: number }
export const TEXT: TextOpts = { t: '', font: 'single', way: 'single', align: 'left', gap: 0, lead: 50, slant: 0, arc: 0 }
let own = ''
/** The user's own TTF, OTF or WOFF font. Kept while the app is open. */
export async function loadFont(f: File) {
  const name = 'custom' + Date.now()
  try { const x = new FontFace(name, await f.arrayBuffer()); await x.load(); document.fonts.add(x) } catch { throw Error(t('This font cannot be opened. Use TTF, OTF or WOFF')) }
  own = name; return f.name.replace(/\.[^.]+$/, '')
}
const LX = { left: 0, center: .5, right: 1 }
export async function textLines(o: TextOpts): Promise<Line[]> {
  const L = o.t.split('\n').map(s => s.trimEnd()); let out: Line[] = [], fs = 14, y0 = 0
  if (o.font === 'single' && canWrite(L.join('\n'))) {                                                              // single-line letters, no image
    const R = L.map(t => writeLine(t, 2 + o.gap * .08)), W = Math.max(...R.map(r => r.w)); y0 = 10
    R.forEach((r, i) => { for (const l of r.l) out.push(l.map(p => [p[0] + (W - r.w) * LX[o.align], p[1] + 10 + i * fs * (.8 + o.lead / 100)] as Pt)) })
  } else {
    const f = FONTS.find(x => x.id === o.font), n = Math.max(1, ...L.map(a => a.length)); fs = Math.max(70, Math.min(150, 2600 / n))
    const css = o.font === 'custom' ? `${fs}px "${own}", sans-serif` : `${f!.w} ${fs}px ${f!.css}`; await document.fonts.load(css, o.t).catch(() => {})
    const cv = document.createElement('canvas'), x = cv.getContext('2d', { willReadFrequently: true })!, prep = () => { x.font = css; if ('letterSpacing' in x) x.letterSpacing = `${o.gap * fs * .008}px` }; prep()
    const W = Math.max(...L.map(a => x.measureText(a).width)), step = fs * (.85 + o.lead / 100); y0 = fs * 1.15
    cv.width = Math.min(4000, Math.ceil(W + fs)); cv.height = Math.min(5000, Math.ceil((L.length - 1) * step + fs * 1.95)); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.fillStyle = '#000'; prep()
    L.forEach((a, i) => x.fillText(a, fs / 2 + (W - x.measureText(a).width) * LX[o.align], fs * 1.15 + i * step))
    out = o.way === 'single' ? makeArt('drawing', toGray(cv), { ...PRESET, clean: 0 }) : makeArt('outline', toGray(cv), { ...PRESET, clean: 0, detail: 50, dark: o.way === 'solid' ? 100 : 0, size: 20 })
  }
  if (!out.length || (!o.slant && !o.arc)) return out
  const k = Math.tan(o.slant * Math.PI / 180), [a, b, c, d] = bbox(out), w = c - a, A = o.arc / 100 * Math.PI, up = A > 0, r = A ? Math.max(w / Math.abs(A), (d - b) * 1.15) : 0
  return out.map(l => {
    const p: Line = [l[0]]; for (let i = 1; i < l.length; i++) { const u = l[i - 1], v = l[i], m = A ? Math.ceil(dist(u, v) / (fs * .06)) : 1; for (let j = 1; j <= m; j++) p.push([u[0] + (v[0] - u[0]) * j / m, u[1] + (v[1] - u[1]) * j / m]) }
    return p.map(([x, y]) => { x += (y0 - y) * k; if (!A) return [x, y] as Pt; const t = (x - (a + c) / 2) / r, q = up ? r + (y0 - y) : r - (y0 - y); return [q * Math.sin(t), up ? -q * Math.cos(t) : q * Math.cos(t)] as Pt })
  })
}
export function svgLines(src: string): Line[] {
  const d = new DOMParser().parseFromString(src, 'image/svg+xml'), r = d.documentElement
  if (r.nodeName.toLowerCase() !== 'svg') throw Error(t('This is not a valid SVG'))
  r.querySelectorAll('script,foreignObject,image,style,animate,set').forEach(e => e.remove())
  for (const e of [r, ...r.querySelectorAll('*')]) for (const a of [...e.attributes]) if (/^on|href$/i.test(a.name)) e.removeAttribute(a.name)
  const box = document.createElement('div'); box.style.cssText = 'position:absolute;left:-9999px;top:0;width:1000px;height:1000px;visibility:hidden'
  document.body.append(box)
  const s = document.importNode(r, true) as unknown as SVGSVGElement, W = parseFloat(s.getAttribute('width') ?? ''), H = parseFloat(s.getAttribute('height') ?? '')
  if (!s.getAttribute('viewBox') && W && H) s.setAttribute('viewBox', `0 0 ${W} ${H}`)
  s.setAttribute('width', '1000'); s.setAttribute('height', '1000'); box.append(s)
  const out: Line[] = []
  try {
    for (const e of s.querySelectorAll<SVGGeometryElement>('path,line,polyline,polygon,rect,circle,ellipse')) {
      if (e.closest('defs,clipPath,mask,symbol,pattern,marker')) continue
      let n: number; try { n = e.getTotalLength() } catch { continue }
      if (!n) continue
      const M = e.getCTM()!, z = Math.hypot(M.a, M.b) || 1, N = Math.ceil(n / Math.max(n / 20000, 1.2 / z)); let l: Line = [], o: DOMPoint | null = null
      for (let i = 0; i <= N; i++) {
        const p: DOMPoint = e.getPointAtLength(i * n / N)
        if (o && Math.hypot(p.x - o.x, p.y - o.y) > n / N * 1.6) { if (l.length > 1) out.push(l); l = [] }
        l.push([+(M.a * p.x + M.c * p.y + M.e).toFixed(2), +(M.b * p.x + M.d * p.y + M.f).toFixed(2)]); o = p
      }
      if (l.length > 1) out.push(l)
    }
  } finally { box.remove() }
  if (!out.length) throw Error(t('The SVG has no lines. Convert its text to paths first'))
  return out
}
/** A phone may hide the file extension, so G-code is also recognized by content. */
export const isGcode = (t: string) => (t.match(/^\s*(?:N\d+\s+)?G0?[0123]\s[^\n]*[XY]\s*-?[\d.]/gmi) ?? []).length >= 3
export function gcodeLines(src: string): Line[] {
  let x = 0, y = 0, z = 0, abs = true, on: boolean | null = null
  const mv: { a: Pt; P: Pt[]; z: number; g: number; on: boolean | null }[] = []
  for (const raw of src.split(/\r?\n/)) {
    const l = raw.replace(/;.*|\(.*?\)/g, '').trim().toUpperCase(), c = l.match(/^[GM]\d+/)?.[0]; if (!c) continue
    const v = (k: string) => { const m = l.match(new RegExp(k + '\\s*(-?[\\d.]+)')); return m ? +m[1] : null }, n = +c.slice(1)
    if (c[0] === 'M') { if (n === 3 || n === 4) on = v('S') !== 0; else if (n === 5) on = false; continue }
    if (n === 90) abs = true; else if (n === 91) abs = false
    else if (n === 92) { x = v('X') ?? x; y = v('Y') ?? y; z = v('Z') ?? z }
    else if (n <= 3) {
      const to = (k: string, o: number) => { const q = v(k); return q === null ? o : abs ? q : o + q }, nx = to('X', x), ny = to('Y', y), nz = to('Z', z)
      if (nx !== x || ny !== y) {
        let P: Pt[] = [[nx, ny]]; const I = v('I'), J = v('J')
        if (n > 1 && (I !== null || J !== null)) {
          const cx = x + (I ?? 0), cy = y + (J ?? 0), r = Math.hypot(x - cx, y - cy), s = Math.atan2(y - cy, x - cx); let e = Math.atan2(ny - cy, nx - cx)
          if (n === 2 && e >= s) e -= 2 * Math.PI; if (n === 3 && e <= s) e += 2 * Math.PI
          const N = Math.min(2000, Math.max(4, Math.ceil(Math.abs(e - s) * r / .5))); P = Array.from({ length: N }, (_, i) => [cx + r * Math.cos(s + (e - s) * (i + 1) / N), cy + r * Math.sin(s + (e - s) * (i + 1) / N)] as Pt)
        }
        mv.push({ a: [x, y], P, z: nz, g: n, on })
      }
      x = nx; y = ny; z = nz
    }
  }
  if (!mv.length) throw Error(t('The G-code file has no lines'))
  let lo = Infinity, hi = -Infinity; for (const m of mv) { lo = Math.min(lo, m.z); hi = Math.max(hi, m.z) }
  const out: Line[] = []; let l: Line | null = null
  for (const m of mv) {
    const down = m.on !== null ? m.on && m.g > 0 : hi - lo > .3 ? m.z < lo + (hi - lo) * .4 : m.g > 0
    if (!down) { l = null; continue }
    if (!l) { l = [[m.a[0], -m.a[1]]]; out.push(l) }
    for (const p of m.P) l.push([+p[0].toFixed(3), -p[1].toFixed(3)])
  }
  if (!out.length) throw Error(t('No pen-down moves found in the G-code file'))
  return out
}

/** Ready-made shapes; seed changes the look. */
export const SHAPES = [{ id: 'smiley', name: 'Smiley' }, { id: 'spiro', name: 'Spirograph' }, { id: 'mandala', name: 'Mandala' }, { id: 'hills', name: 'Hills' }, { id: 'flower', name: 'Flower' }] as const
export type ShapeId = typeof SHAPES[number]['id']
export function shape(id: ShapeId, seed: number): Line[] {
  let s = seed * 7919 + 17; const R = () => (s = s * 48271 % 2147483647) / 2147483647, C = Math.cos, S = Math.sin, T = 2 * Math.PI
  const arc = (x: number, y: number, rx: number, ry: number, a = 0, b = T, n = 90): Line => Array.from({ length: n + 1 }, (_, i) => { const t = a + (b - a) * i / n; return [x + rx * C(t), y + ry * S(t)] as Pt })
  if (id === 'smiley') return [arc(0, 0, 100, 100, 0, T, 160), ...[-1, 1].flatMap(k => [16, 11, 6].map(r => arc(36 * k, -30, r * .8, r * 1.25))), arc(0, 12, 58, 52, .15, Math.PI - .15), arc(0, 12, 58, 40, .15, Math.PI - .15), ...[-1, 1].map(k => arc(62 * k, 22, 9, 5))]
  if (id === 'spiro') {
    const p = 23 + Math.floor(R() * 40), q = 5 + 2 * Math.floor(R() * 7), gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a, k = q / p, d = .5 + R() * .9, turns = q / gcd(p, q), out: Line[] = []
    for (let j = 0; j < 3; j++) { const e = d * (1 - j * .17); out.push(Array.from({ length: 3601 }, (_, i) => { const t = T * turns * i / 3600; return [100 * ((1 - k) * C(t) + e * k * C((1 - k) / k * t)), 100 * ((1 - k) * S(t) - e * k * S((1 - k) / k * t))] as Pt })) }
    return out
  }
  if (id === 'mandala') {
    const out: Line[] = [], n = 8 + 2 * Math.floor(R() * 5); let r = 9
    out.push(arc(0, 0, 6, 6))
    for (let ring = 0; ring < 7; ring++) {
      const h = 9 + R() * 9, kind = Math.floor(R() * 3), m = n * (ring > 3 ? 2 : 1); out.push(arc(0, 0, r, r, 0, T, 140))
      for (let i = 0; i < m; i++) {
        const a = T * (i + (ring % 2) / 2) / m, w = Math.PI / m * .92, at = (u: number, v: number): Pt => [(r + v * h) * C(a + u * w), (r + v * h) * S(a + u * w)]
        if (kind === 0) for (const f of [1, .55]) out.push(Array.from({ length: 25 }, (_, k) => at(f * C(Math.PI * k / 24), f * S(Math.PI * k / 24) ** .8)))
        else if (kind === 1) out.push([at(-1, 0), at(0, 1), at(1, 0)], [at(-.5, 0), at(0, .5), at(.5, 0)])
        else { const c = at(0, .5), q = h * .4; out.push(arc(c[0], c[1], q, q, 0, T, 28)) }
      }
      r += h
    }
    out.push(arc(0, 0, r, r, 0, T, 200)); return out
  }
  if (id === 'hills') {
    const out: Line[] = [], N = 34, top = new Float64Array(201).fill(Infinity), ph = Array.from({ length: 5 }, () => [R() * T, .3 + R() * 1.4, R()])
    for (let j = N - 1; j >= 0; j--) {
      let run: Line = []
      for (let i = 0; i <= 200; i++) {
        const x = i / 200, env = Math.exp(-(((x - .5) / .2) ** 2)), z = ph.reduce((v, [a, f, w]) => v + w * S(a * 3 + x * 26 * f + j * .55 * f), 0), y = j * 6 - env * Math.abs(z) * 16 - S(x * 90 + j) * .25
        if (y < top[i] - .2) { run.push([x * 170, y]); top[i] = y } else { if (run.length > 2) out.push(run); run = [] }
      }
      if (run.length > 2) out.push(run)
    }
    return out
  }
  const k = 3 + Math.floor(R() * 5), t = R() * .6                                                             // flower
  return Array.from({ length: 13 }, (_, j) => { const a = 1 - j * .07, o = t * j / 6; return Array.from({ length: 361 }, (_, i) => { const u = T * i / 360, r = 100 * a * (.45 + .55 * Math.abs(C(k * u / 2 + o))); return [r * C(u + o * .4), r * S(u + o * .4)] as Pt }) })
}
