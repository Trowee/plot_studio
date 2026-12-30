import { expect, test } from 'vitest'
import { LAYOUT, bbox, lineLen, makePlan, rub, unmap, type Line, type Pt, type Rect } from '../src/core/geo'
let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647
const O = { paper: [25, 40, 225, 280] as Rect, margin: 10, start: [190, 10] as Pt, draw: 30, travel: 100, accel: 1000, lift: 4 }
test('the drawing stays out of the pen square and the margin, in every corner and rotation', () => {
  for (const hole of [[1, 1, 19, 19], [181, 1, 199, 19], [1, 221, 19, 239], [181, 221, 199, 239]] as Rect[]) for (const rot of [0, 90, 180, 270]) {
    const L = Array.from({ length: 100 }, () => Array.from({ length: 4 }, () => [rnd() * 900, rnd() * 500] as Pt))
    for (const l of makePlan(L, { rot, scale: 1.4, x: 12, y: -9 }, { ...O, hole }).lines) for (let i = 1; i < l.length; i++) for (let t = 0; t <= 20; t++) {
      const x = l[i - 1][0] + (l[i][0] - l[i - 1][0]) * t / 20, y = l[i - 1][1] + (l[i][1] - l[i - 1][1]) * t / 20
      if (x > hole[0] + .05 && x < hole[2] - .05 && y > hole[1] + .05 && y < hole[3] - .05) throw Error(`inside the square ${x} ${y}`)
      if (x < 9.98 || x > 190.02 || y < 9.98 || y > 230.02) throw Error(`over the margin ${x} ${y}`)
    }
  }
})
test('up in the image is up on paper', () => { const p = makePlan([[[0, 0], [10, 0]], [[0, 0], [0, 20]]], LAYOUT, { ...O, hole: null }); expect(Math.max(...p.lines.flat().map(q => q[1]))).toBeGreaterThan(200) })
test('ordering keeps all lines and is fast', () => {
  const L: Line[] = Array.from({ length: 6000 }, () => { const x = rnd() * 180, y = rnd() * 220; return [[x, y], [x + 3, y + 1]] as Line })
  const t = Date.now(), p = makePlan(L, LAYOUT, { ...O, hole: null })
  expect(Date.now() - t).toBeLessThan(3000); expect(p.ink).toBeGreaterThan(6000 * 3 * .95); expect(lineLen(p.lines[0])).toBeGreaterThan(0)
})
test('an invalid drawing is rejected', () => { expect(() => makePlan([[[0, 0], [NaN, 1]]], LAYOUT, { ...O, hole: null })).toThrow(/invalid/); expect(() => makePlan([], LAYOUT, { ...O, hole: null })).toThrow(/no lines/) })
test('the eraser removes only the circle and the rest stays in place', () => {
  const L: Line[] = [[[0, 0], [100, 0]], [[0, 50], [100, 50]]], box = bbox(L), a = makePlan(L, { ...LAYOUT, rot: 90 }, { ...O, hole: null, box })
  for (const rot of [0, 90, 180, 270]) { const p = makePlan(L, { ...LAYOUT, rot, x: 7 }, { ...O, hole: null, box }), q = unmap(p, p.lines[0][0]); expect(Math.min(Math.abs(q[1]), Math.abs(q[1] - 50))).toBeLessThan(.1); expect(q[0]).toBeGreaterThan(-.1); expect(q[0]).toBeLessThan(100.1) }
  const R = rub(L, [50, 0], 10); expect(R.length).toBe(3); expect(R.reduce((s, l) => s + lineLen(l), 0)).toBeCloseTo(180, 5)
  expect(makePlan(R, { ...LAYOUT, rot: 90 }, { ...O, hole: null, box }).size).toEqual(a.size); expect(rub(L, [50, 25], 10)).toBe(L)
})
