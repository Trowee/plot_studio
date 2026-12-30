import { describe, expect, test } from 'vitest'
import { PRESET, STYLES, makeArt, type Gray } from '../src/core/art'
import { LAYOUT, makePlan, toMm, unmap, type Pt } from '../src/core/geo'
import { gcodeLines, isGcode } from '../src/core/input'
import { canWrite, glyph, writeLine } from '../src/core/strokes'

// a head on a light background: enough tones for every style
const W = 200, H = 260, im: Gray = { w: W, h: H, d: Float32Array.from({ length: W * H }, (_, i) => { const x = (i % W - 100) / 70, y = ((i / W | 0) - 130) / 95, r = Math.hypot(x, y); return r > 1 ? 245 : 90 + 110 * (1 - r) * (1 + x) / 1.5 + (Math.hypot(x - .35, y + .2) < .12 ? -80 : 0) }) }
const flat = (v: number): Gray => ({ w: 80, h: 60, d: new Float32Array(4800).fill(v) })
describe('styles', () => {
  for (const s of STYLES) test(s.name, () => {
    const l = makeArt(s.id, im, PRESET)
    if (s.id === 'blank') expect(l).toEqual([]); else expect(l.length).toBeGreaterThan(0)
    for (const o of [{ detail: 100, dark: 100, clean: 0, size: 0, edge: 60, frame: 'double' as const }, { detail: 0, dark: 0, clean: 100, size: 100, wob: 100, invert: true, frame: 'oval' as const, angle: 90 }])
      for (const q of makeArt(s.id, im, { ...PRESET, ...o })) for (const [x, y] of q) if (!(x > -40 && x < W + 40 && y > -40 && y < H + 40)) throw Error(`${s.id} ${x} ${y}`)
    makeArt(s.id, flat(255), PRESET); makeArt(s.id, flat(0), PRESET)
  }, 30000)
})
// a face with 478 points like the model gives: only the ones the style uses must be in place
const face = (cx: number, cy: number, k: number, tilt = 0): Pt[] => {
  const o = Array.from({ length: 478 }, () => [0, 0] as Pt), put = (a: number[], f: (t: number) => Pt) => a.forEach((i, j) => { const [x, y] = f(a.length > 1 ? j / (a.length - 1) : .5); o[i] = [x, y] })
  put([234, 93, 132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361, 323, 454, 356, 389, 251, 284, 332, 297, 338, 10, 109, 67, 103, 54, 21, 162, 127], t => [-Math.cos(t * 6.1) * 60, Math.sin(t * 6.1) * 80])
  for (const [sx, u, l, up, lo, ir, fold] of [[-28, [33, 246, 161, 160, 159, 158, 157, 173, 133], [7, 163, 144, 145, 153, 154, 155], [70, 63, 105, 66, 107], [46, 53, 52, 65, 55], [468, 469, 470, 471, 472], [247, 30, 29, 27, 28, 56]], [28, [362, 398, 384, 385, 386, 387, 388, 466, 263], [382, 381, 380, 374, 373, 390, 249], [300, 293, 334, 296, 336], [276, 283, 282, 295, 285], [473, 474, 475, 476, 477], [286, 258, 257, 259, 260, 467]]] as [number, ...number[][]][]) {
    put(u, t => [sx - 12 + 24 * t, -10 - 5 * Math.sin(t * Math.PI)]); put(l, t => [sx - 9 + 18 * t, -10 + 4 * Math.sin(t * Math.PI)]); put(fold, t => [sx - 11 + 22 * t, -18])
    const e = sx < 0 ? 1 : -1; put(up, t => [sx + e * (-14 + 28 * t), -28]); put(lo, t => [sx + e * (-14 + 28 * t), -23]); put(ir, t => t ? [sx + 5 * Math.cos(t * 6), -10 + 5 * Math.sin(t * 6)] : [sx, -10])
  }
  put([129, 64, 98, 97, 2, 326, 327, 294, 358], t => [-12 + 24 * t, 15 + 5 * Math.sin(t * Math.PI)]); o[1] = [0, 12]; put([411, 426], t => [30 - 10 * t, 25]); put([206, 187], t => [-20 - 10 * t, 25])
  const L = (a: number[], b: number) => put(a, t => [-20 + 40 * t, 38 + b * Math.sin(t * Math.PI)]); L([61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291], -5); L([146, 91, 181, 84, 17, 314, 405, 321, 375], 7); L([78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308], 0); L([95, 88, 178, 87, 14, 317, 402, 318, 324], 1)
  const c = Math.cos(tilt), s = Math.sin(tilt); return o.map(([x, y]) => [cx + k * (x * c - y * s), cy + k * (x * s + y * c)])
}
test('Best mix: face straight, tilted, tiny and cut off at the edge', () => {
  const mask = Float32Array.from({ length: W * H }, (_, i) => Math.hypot((i % W - 100) / 80, ((i / W | 0) - 125) / 110) < 1 || (i / W | 0) > 200 ? 1 : 0)
  for (const [cx, cy, k, tilt] of [[100, 130, 1, 0], [100, 130, 1, .5], [100, 60, .25, -.3], [185, 40, 1.1, 0], [100, 130, .02, 0]]) for (const o of [{}, { detail: 0, dark: 0, clean: 100, size: 100 }, { detail: 100, dark: 100, clean: 0, size: 0, angle: 90, invert: true }]) {
    const l = makeArt('bestmix', { ...im, mask, face: face(cx, cy, k, tilt) }, { ...PRESET, ...o }); expect(l.length).toBeGreaterThan(20)
    for (const q of l) { expect(q.length).toBeGreaterThan(1); for (const [x, y] of q) if (!Number.isFinite(x + y)) throw Error('not a number') }
  }
  expect(makeArt('bestmix', { ...im, mask, face: face(100, 130, 1) }, PRESET)).not.toEqual(makeArt('portrait', im, PRESET))
  makeArt('bestmix', { ...im, mask: new Float32Array(W * H), face: face(100, 130, 1) }, PRESET)
}, 60000)
test('font: English and Serbian letters, Latin and Cyrillic', () => {
  for (const c of 'ABCČĆDĐEFGHIJKLMNOPQRSŠTUVWXYZŽabcčćdđefghijklmnopqrsštuvwxyzžАБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШабвгдђежзијклљмнњопрстћуфхцчџш0123456789.,!?-+:;()&@') { expect(canWrite(c), c).toBe(true); const g = glyph(c)!; expect(g, c).toBeTruthy(); expect(writeLine(c, 2).l.length, c).toBeGreaterThan(0) }
  expect(writeLine('ćao đaci', 2).w).toBeGreaterThan(writeLine('ćao', 2).w)
})
test('paper and drawing: a point goes to paper and back to the same place', () => {
  for (const rot of [0, 90, 180, 270]) {
    const p = makePlan([[[0, 0], [100, 0], [100, 50]]], { ...LAYOUT, rot, scale: .6, mirror: rot === 90 } as typeof LAYOUT, { paper: [20, 20, 230, 317], margin: 10, hole: null, start: [0, 0], draw: 30, travel: 100, accel: 1000, lift: 4 } as Parameters<typeof makePlan>[2])
    for (const q of [[0, 0], [37, 12], [100, 50]] as Pt[]) { const b = unmap(p, toMm(p.map, q)); expect(b[0]).toBeCloseTo(q[0], 4); expect(b[1]).toBeCloseTo(q[1], 4) }
  }
})
test('G-code is recognized without a file extension', () => {
  const g = '; drawing\nG90\nG0 X10 Y10 Z5\nG1 Z0\nG1 X20 Y10 F900\nG1 X20 Y30\nG0 Z5\n'
  expect(isGcode(g)).toBe(true); expect(gcodeLines(g).length).toBe(1); expect(isGcode('Hello, this is G1 text\nX and Y')).toBe(false); expect(isGcode('<svg><path d="M0 0"/></svg>')).toBe(false)
})
