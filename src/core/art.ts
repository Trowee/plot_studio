import { clipLine, type Line, type Pt } from './geo'
import * as A from './classic'
import * as B from './more'
import { bestmix } from './bestmix'
import { blur, darkness, type ArtOpts, type Gray } from './raster'
export { PRESET, type ArtOpts, type Frame, type Gray } from './raster'

export type StyleId = 'bestmix' | 'portrait' | 'sketch' | 'hatching' | 'strokes' | 'scribble' | 'comic' | 'engraving' | 'waves' | 'spiral' | 'loops' | 'rings' | 'rays' | 'relief' | 'wind' | 'single' | 'maze' | 'contours'
  | 'dots' | 'halftone' | 'pixels' | 'crossstitch' | 'triangles' | 'mosaic' | 'letters' | 'drawing' | 'outline' | 'blank'
export type GroupId = 'hand' | 'lines' | 'shapes' | 'drawn'
export const GROUPS: { id: GroupId; name: string }[] = [{ id: 'hand', name: 'By hand' }, { id: 'lines', name: 'From lines' }, { id: 'shapes', name: 'From shapes' }, { id: 'drawn', name: 'Drawn' }]
/** The sliders a style really uses, under the name that makes sense for it. */
export type Ctl = 'detail' | 'dark' | 'clean' | 'size' | 'angle' | 'seed' | 'word'
export interface Style { id: StyleId; name: string; hint: string; photo: boolean; group: GroupId; ctl: Partial<Record<Ctl, string>> }
const D = 'Detail', S = 'Shadows', C = 'Remove tiny strokes', R = 'Line spacing', U = 'Angle', V = 'Shuffle'
export const STYLES: Style[] = [
  { id: 'bestmix', name: 'Best mix', hint: 'Clean outlines, beard and brows hair by hair, shading only where needed. Removes the background for you', photo: true, group: 'hand', ctl: { detail: D, dark: S, size: R, angle: 'Shading angle', clean: C, seed: V } },
  { id: 'portrait', name: 'Portrait', hint: 'Soft shading, hair and beard drawn hair by hair. Best for close-up faces', photo: true, group: 'hand', ctl: { detail: D, dark: S, size: R, angle: 'Shading angle', clean: C, seed: V } },
  { id: 'sketch', name: 'Sketch', hint: 'Quick sketch, for people and animals', photo: true, group: 'hand', ctl: { detail: D, dark: S, size: R, angle: 'Shading angle', clean: C } },
  { id: 'hatching', name: 'Hatching', hint: 'Shading from crossed lines', photo: true, group: 'hand', ctl: { detail: 'Density', dark: S, angle: U, clean: C } },
  { id: 'strokes', name: 'Strokes', hint: 'Short strokes that follow the shape, like fur', photo: true, group: 'hand', ctl: { detail: 'Density', dark: S, size: 'Stroke length', angle: 'Turn strokes', seed: V } },
  { id: 'scribble', name: 'Scribble', hint: 'Scribbles until it gets dark', photo: true, group: 'hand', ctl: { detail: 'Density', dark: S, size: 'Swing', angle: 'Direction', seed: V } },
  { id: 'comic', name: 'Comic', hint: 'Outlines, dots and solid blacks', photo: true, group: 'hand', ctl: { detail: D, dark: S, size: 'Dot size', angle: U, clean: C } },
  { id: 'engraving', name: 'Engraving', hint: 'Like on a banknote', photo: true, group: 'lines', ctl: { detail: 'Density', dark: S, size: 'Bend', angle: U } },
  { id: 'waves', name: 'Waves', hint: 'A photo made of wavy lines', photo: true, group: 'lines', ctl: { detail: 'Density', dark: S, size: 'Wave height', angle: U } },
  { id: 'relief', name: 'Relief', hint: 'Lines rise like hills', photo: true, group: 'lines', ctl: { detail: 'Density', dark: S, size: 'Height' } },
  { id: 'spiral', name: 'Spiral', hint: 'One spiral from the center', photo: true, group: 'lines', ctl: { detail: 'Density', dark: S, size: 'Wave height' } },
  { id: 'rings', name: 'Rings', hint: 'Circles around the center, like tree rings', photo: true, group: 'lines', ctl: { detail: 'Density', dark: S } },
  { id: 'rays', name: 'Rays', hint: 'All lines start at the center', photo: true, group: 'lines', ctl: { detail: 'Density', dark: S, angle: U } },
  { id: 'loops', name: 'Loops', hint: 'A winding line full of loops', photo: true, group: 'lines', ctl: { detail: 'Density', dark: S, size: 'Loop size' } },
  { id: 'wind', name: 'Wind', hint: 'Lines flow like wind across the image', photo: true, group: 'lines', ctl: { detail: 'Density', dark: S, size: 'Wave width', angle: 'Direction', seed: 'New wind' } },
  { id: 'single', name: 'One line', hint: 'The whole drawing without lifting the pen', photo: true, group: 'lines', ctl: { detail: D, dark: S, seed: V } },
  { id: 'maze', name: 'Maze', hint: 'One angular line, denser in the dark', photo: true, group: 'lines', ctl: { detail: 'Density', dark: S, seed: V } },
  { id: 'contours', name: 'Contours', hint: 'Layers like on a map', photo: true, group: 'lines', ctl: { detail: 'Layers', dark: S, clean: C } },
  { id: 'dots', name: 'Dots', hint: 'Dots only. Pretty, but slow to draw', photo: true, group: 'shapes', ctl: { detail: 'Number of dots', dark: S, size: 'Dot size', seed: V } },
  { id: 'halftone', name: 'Halftone', hint: 'Like a picture in an old newspaper', photo: true, group: 'shapes', ctl: { detail: 'Number of circles', dark: S, size: 'Fill', angle: U } },
  { id: 'pixels', name: 'Pixels', hint: 'Squares inside squares', photo: true, group: 'shapes', ctl: { detail: 'Number of squares', dark: S, size: 'Fill', angle: U } },
  { id: 'crossstitch', name: 'Cross-stitch', hint: 'Stitch by stitch, like embroidery', photo: true, group: 'shapes', ctl: { detail: 'Number of stitches', dark: S, size: 'Stitch size', angle: U } },
  { id: 'triangles', name: 'Triangles', hint: 'An image made of hatched triangles', photo: true, group: 'shapes', ctl: { detail: 'Number of triangles', dark: S, size: R, angle: U, seed: V } },
  { id: 'mosaic', name: 'Mosaic', hint: 'Cells like cracked glass', photo: true, group: 'shapes', ctl: { detail: 'Number of cells', dark: S, size: 'Evenness', seed: V } },
  { id: 'letters', name: 'Letters', hint: 'An image written with your text', photo: true, group: 'shapes', ctl: { detail: 'Number of rows', dark: S, size: 'Letter size', word: 'Text' } },
  { id: 'drawing', name: 'Drawing', hint: 'For things already drawn: sketch, signature, line art', photo: false, group: 'drawn', ctl: { detail: D, clean: C } },
  { id: 'outline', name: 'Outline', hint: 'Edges of logos and solid shapes', photo: false, group: 'drawn', ctl: { detail: D, dark: 'Fill with lines', size: R, angle: U, clean: C } },
  { id: 'blank', name: 'No lines', hint: 'The image is only a guide, you do the drawing', photo: false, group: 'drawn', ctl: {} },
]
const MAKE: Record<StyleId, (im: Gray, o: ArtOpts) => Line[]> = {
  bestmix,  sketch: A.sketch, hatching: A.hatching, waves: A.waves, spiral: A.spiral, single: A.single, contours: A.contours, drawing: A.drawing, outline: A.outline, portrait: B.portrait, strokes: B.strokes, scribble: B.scribble, comic: B.comic, engraving: B.engraving, relief: B.relief, rings: B.rings,
  rays: B.rays, loops: B.loops, wind: B.wind, maze: B.maze, dots: B.dots, halftone: B.halftone, pixels: B.pixels, crossstitch: B.crossstitch, triangles: B.triangles, mosaic: B.mosaic, letters: B.letters, blank: B.blank,
}

/** Brightness, contrast and noise smoothing, before any style. */
function prepare(im: Gray, o: ArtOpts): Gray {
  if (o.light === 50 && o.contrast === 50 && !o.soft) return im
  const { w, h } = im, n = w * h, d = new Float32Array(n), s = Float32Array.from({ length: Math.ceil(n / 5) }, (_, i) => im.d[i * 5]).sort(), lo = s[Math.floor(s.length * .01)], k = 1 / Math.max(20, s[Math.floor(s.length * .985)] - lo)
  const g = 2 ** ((50 - o.light) / 28), c = 2 ** ((o.contrast - 50) / 25)
  for (let i = 0; i < n; i++) { const v = Math.min(1, Math.max(0, (im.d[i] - lo) * k)) ** g; d[i] = 255 * (v < .5 ? .5 * (2 * v) ** c : 1 - .5 * (2 - 2 * v) ** c) }
  return { ...im, d: blur(d, w, h, o.soft / 100 * 9 * Math.max(w, h) / 900) }
}
/** A slight wobble of the whole drawing, so lines look hand drawn. */
function shake(L: Line[], a: number, u: number): Line[] {
  if (a <= 0) return L
  const k = a / 100 * 5 * u, f = .055 / u, step = 9 * u
  return L.map((l, n) => {
    const p: Line = [l[0]]; for (let i = 1; i < l.length; i++) { const A = l[i - 1], B = l[i], m = Math.min(400, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / step)); for (let j = 1; j <= m; j++) p.push([A[0] + (B[0] - A[0]) * j / m, A[1] + (B[1] - A[1]) * j / m]) }
    return p.map(([x, y]) => [x + k * (Math.sin(y * f + n * .9) * .6 + Math.sin(x * f * 1.9 + n) * .4), y + k * (Math.sin(x * f * 1.1 + n * 1.3) * .6 + Math.sin(y * f * 2.1 + n * .7) * .4)] as Pt)
  })
}
function framed(L: Line[], o: ArtOpts, w: number, h: number): Line[] {
  if (o.frame === 'none') return L
  const rect = (m: number): Line => [[m, m], [w - m, m], [w - m, h - m], [m, h - m], [m, m]], u = Math.max(w, h) / 900
  if (o.frame !== 'oval') return [...L.flatMap(l => clipLine(l, [0, 0, w, h], null)), rect(0), ...(o.frame === 'double' ? [rect(-9 * u)] : [])]
  const rx = w / 2, ry = h / 2, ov = (k: number): Line => Array.from({ length: 181 }, (_, i) => [rx + k * rx * Math.cos(i * Math.PI / 90), ry + k * ry * Math.sin(i * Math.PI / 90)] as Pt), out: Line[] = [ov(1)]
  const v = (p: Pt) => ((p[0] - rx) / rx) ** 2 + ((p[1] - ry) / ry) ** 2
  for (const l of L) {                                                                                             // clip to the ellipse; the crossing is found by bisection
    let run: Line = v(l[0]) < 1 ? [l[0]] : []
    for (let i = 1; i < l.length; i++) { const a = v(l[i - 1]) < 1, b = v(l[i]) < 1; if (a !== b) { let p = a ? l[i - 1] : l[i], q = a ? l[i] : l[i - 1]; for (let k = 0; k < 12; k++) { const m: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; if (v(m) < 1) p = m; else q = m } run.push(p); if (a) { if (run.length > 1) out.push(run); run = [] } } if (b) run.push(l[i]) }
    if (run.length > 1) out.push(run)
  }
  return out
}
export function makeArt(id: StyleId, src: Gray, o: ArtOpts): Line[] {
  const im = prepare(src, o), u = Math.max(im.w, im.h) / 900, L = MAKE[id](im, o)
  if (o.edge > 0 && id !== 'blank') L.push(...A.sketchLines(im, { ...o, detail: 20 + o.edge * .55, clean: Math.max(o.clean, 40) }, darkness(im, { ...o, dark: 50 }, .7)))
  return framed(shake(L, o.wob, u), o, im.w, im.h).map(l => l.map(p => [Math.round(p[0] * 20) / 20, Math.round(p[1] * 20) / 20] as Pt))
}

/** A photo has many midtones; a drawing or a logo does not. */
export function guessPhoto(im: Gray) {
  let mid = 0, n = 0; const s = blur(im.d, im.w, im.h, 2)
  for (let i = 0; i < s.length; i += 5) { n++; if (s[i] > 60 && s[i] < 205) mid++ }
  return mid / n > .3
}
