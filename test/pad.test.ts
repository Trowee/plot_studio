import { describe, expect, test } from 'vitest'
import type { Pt } from '../src/core/geo'
import { meshArea, padProblem } from '../src/core/printer'
import { DEFAULTS } from '../src/core/settings'
const M = { lim: [0, 0, 325, 325] as any, home: [201.16, 133.34] as Pt, probe: [-36.16, 31.66] as Pt, mesh: [20, 32, 292, 300] as any, eddy: true, zmax: 482.5, force: true, trip: .5 }
describe('corner foam', () => {
  test('a corner does not get in the way of homing, the middle does', () => {
    expect(padProblem({ ...DEFAULTS, pad: [270, 20] }, M)).toBe(''); expect(padProblem({ ...DEFAULTS, pad: [170, 140] }, M)).toMatch(/comes down to home/)
    expect(padProblem({ ...DEFAULTS, pad: [200, 60], paper: [20, 20, 230, 317] }, M)).toMatch(/under the paper/)
  })
  test('the bed mesh avoids the foam in all four corners', () => {
    for (const pad of [[270, 20], [270, 300], [15, 20], [15, 300]] as Pt[]) {
      const s = { ...DEFAULTS, pad }, a = meshArea(s, M)!; expect(a, String(pad)).not.toBeNull()
      const n = [a[0] + 36.16, a[1] - 31.66, a[2] + 36.16, a[3] - 31.66], q = [pad[0] + 35 - 13, pad[1] - 13, pad[0] + 35 + 13, pad[1] + 13]
      const free = n[0] - 60 >= q[2] - 1 || n[2] + 55 <= q[0] + 1 || n[1] - 40 >= q[3] - 1 || n[3] + 55 <= q[1] + 1
      expect(free, `${pad} ${a}`).toBe(true); expect(a[2] - a[0]).toBeGreaterThanOrEqual(99)
    }
  })
})

