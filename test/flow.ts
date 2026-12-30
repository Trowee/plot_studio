import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { LAYOUT, dist, type Line, type Pt } from '../src/core/geo'
import { makeNet, type Net } from '../src/core/net'
import { Printer } from '../src/core/printer'
import { JsRunner, type Runner } from '../src/core/runner'
import { fake } from './fake'

const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
function device(host: string, dev: string, mem = new Map<string, string>(), run: (n: Net) => Runner = n => new JsRunner(() => n)) {
  const net = makeNet(host), p = new Printer({ net: () => net, runner: run(net), dev, store: { get: k => mem.get(k) ?? null, set: (k, v) => void mem.set(k, v) } })
  return { p, mem }
}
// circles and zigzags: short and long lines
const ART: Line[] = [...Array.from({ length: 25 }, (_, i) => Array.from({ length: 41 }, (_, k) => [50 + (4 + i * 3) * Math.cos(k * Math.PI / 20), 80 + (4 + i * 3) * Math.sin(k * Math.PI / 20)] as Pt)), Array.from({ length: 200 }, (_, i) => [i * .6, i % 2 ? 170 : 175] as Pt)]

export const flow = (mode: 'station' | 'paper', run?: (n: Net) => Runner) => describe('full run: ' + mode, () => {
  const F = fake(35), S = F.S; let host = '', A: ReturnType<typeof device>, B: ReturnType<typeof device>
  const g = () => A.p.get()
  beforeAll(async () => { host = '127.0.0.1:' + await F.listen(); A = device(host, 'pc', undefined, run); B = device(host, 'tel') })
  afterAll(() => void F.srv.close())
  test('nothing moves before homing', async () => {
    await A.p.poll(); expect(g().online).toBe(true); expect(g().homed).toBe(false)
    await A.p.jog(10, 0); expect(g().err).toMatch(/Home it first/); expect(S.log).toEqual([])
    await A.p.set({ padMode: mode, padFoam: 3, foam: mode === 'paper' ? 3 : 0, paperId: 'custom' })
  })
  test('homing, bed mesh and foam position', async () => {
    await A.p.home(false); expect(g().err).toBe(''); expect(g().homed).toBe(true); expect(S.idle).toBe(8 * 3600)
    if (mode === 'station') { await A.p.goBed(205, 140); await A.p.setPad(); expect(g().err).toMatch(/comes down to home/); await A.p.goBed(305, 20); await A.p.setPad(); expect(g().err).toBe(''); expect(g().s.pad).toEqual([270, 20]) }
    await A.p.home(true); expect(g().err).toBe(''); expect(S.meshCmd).toMatch(/METHOD=rapid_scan PROFILE=plot_studio MESH_MIN=\d+,\d+ MESH_MAX=/)
    if (mode === 'station') { const [, y] = S.meshCmd.match(/MESH_MIN=\d+,(\d+)/)!; expect(+y).toBeGreaterThan(100) }
  })
  test('corners, pen and test line', async () => {
    await A.p.toMiddle(); expect(S.pos[2]).toBe(9)
    await A.p.goBed(60, 20); await A.p.corner('a'); await A.p.goBed(260, 260); await A.p.corner('b'); expect(g().err).toBe(''); expect(g().s.paper).toEqual([25, 20, 225, 260])
    await A.p.penSet(); expect(g().err).toMatch(/pen square/)
    await A.p.draw(A.p.plan(ART, LAYOUT)); expect(g().err).toMatch(/Set the pen/)
    await A.p.toPad(); expect(S.pos[2]).toBeCloseTo(9, 1); await A.p.penSet(); expect(g().pen).toBe(true)
    const r = A.p.padRect(); S.paper = mode === 'paper' ? 9 : 6; if (mode === 'station') S.pad = [r[0] - 1, r[1] - 1, r[2] + 1, r[3] + 1]
    S.down = []; await A.p.test(); expect(S.down.length).toBeGreaterThan(8)
    expect(S.down.every(d => d.b[0] >= r[0] - .01 && d.b[0] <= r[2] + .01 && d.b[1] >= r[1] - .01 && d.b[1] <= r[3] + .01)).toBe(true)
  })
  test('drawing, pause from another device, live pressure, resume to the end', async () => {
    const r = A.p.padRect(), plan = A.p.plan(ART, LAYOUT); S.down = []; S.low = []
    const run = A.p.draw(plan); await wait(700); await B.p.poll()
    expect(B.p.get().other?.name).toBe('Plotting'); expect(B.p.get().homed).toBe(true)
    await B.p.jog(5, 0); expect(B.p.get().err).toMatch(/Another device/)
    await expect(A.p.jog(1, 1)).rejects.toThrow(/Please wait/); await A.p.setPress(.5); await A.p.setPace(150); expect(S.pace).toBe(150)
    await B.p.pause(); await run
    const j = g().job!; expect(j.state).toBe('paused'); expect(j.pct).toBeGreaterThan(0); expect(j.pct).toBeLessThan(100); expect(S.pos[2]).toBeGreaterThan(18); expect(S.pace).toBe(100)
    await A.p.resume(); expect(g().err).toBe(''); expect(g().job!.state).toBe('done')
    const inPad = (p: number[]) => p[0] >= r[0] - .02 && p[0] <= r[2] + .02 && p[1] >= r[1] - .02 && p[1] <= r[3] + .02
    const ink = S.down.filter(d => !inPad(d.b)), len = ink.reduce((s, d) => s + dist(d.a as any, d.b as any), 0)
    expect(Math.abs(len - plan.ink)).toBeLessThan(plan.ink * .01 + 3)
    expect(S.low).toEqual([]); expect(S.viol).toEqual([]); expect(S.home).toBe(2)
    const z = ink.map(d => d.b[2]); expect(Math.min(...z)).toBeGreaterThan(S.paper - .75); expect(Math.max(...z)).toBeLessThan(S.paper - .2)
  }, 30000)
  test('stop and errors raise the pen, and resume works', async () => {
    await A.p.toPad(); await A.p.penSet(); const plan = A.p.plan(ART, LAYOUT)
    let run = A.p.draw(plan); await wait(500); await A.p.stop(); await run; expect(g().job).toBeNull(); expect(S.pos[2]).toBeGreaterThan(18)
    S.drop = 6; await A.p.draw(plan); expect(g().err).toMatch(/MCU/); expect(g().job!.state).toBe('paused'); expect(S.pos[2]).toBeGreaterThanOrEqual(12)
    await A.p.resume(); expect(g().job!.state).toBe('done')
  }, 30000)
  test('the end of a drawing raises the pen at least 10 cm above the bed', async () => { expect(S.pos[2]).toBeGreaterThanOrEqual(106); expect(S.log.slice(-4).join()).toMatch(/G1 Z106.*G1 X/) })
  test('raising and lowering the pen while looking for corners', async () => {
    await A.p.toPad(); await A.p.penSet(); const z = S.pos[2], home = S.home
    await A.p.height(1); expect(g().err).toBe(''); expect(S.pos[2]).toBeGreaterThan(z + 10); expect(g().pen).toBe(true); expect(g().homed).toBe(true)
    const hi = S.pos[2]; await A.p.jog(5, 0); expect(S.pos[2]).toBe(hi)
    for (let i = 0; i < 9; i++) await A.p.height(-1); expect(S.pos[2]).toBeGreaterThanOrEqual(z + 3.9); expect(S.pos[2]).toBeLessThan(hi)
    await A.p.toPad(); await A.p.penSet(); await A.p.jog(5, 0); expect(S.pos[2]).toBeGreaterThan(z + 10)                              // it never leaves the paper dragging the pen
    expect(S.home).toBe(home); expect(S.low).toEqual([]); expect(S.viol).toEqual([])
  })
  test('a new instance takes over the state; moving without the app keeps Home, a normal print asks for the pen again', async () => {
    const C = device(host, 'c'); await C.p.poll(); expect(C.p.get().homed).toBe(true); expect(C.p.get().pen).toBe(true); expect(C.p.get().s.paper).toEqual([25, 20, 225, 260])
    const keep = [...S.pos]; S.pos = [50, 50, 30]; const D = device(host, 'd'); await D.p.poll(); expect(D.p.get().homed).toBe(true); expect(D.p.get().pen).toBe(true)
    S.file = 'cube.gcode'; await D.p.poll(); expect(D.p.get().homed).toBe(true); expect(D.p.get().pen).toBe(false); S.file = ''; S.pos = keep
  })
  test('homing with the pen clamped: raises, moves off the bed, asks, and only then goes down', async () => {
    await A.p.homePenDown(); expect(g().err).toMatch(/aside/); expect(S.probe).toBe(0)
    S.mot = false; S.homed = ''; S.pos = [150, 100, 9]; S.real = 0; await A.p.poll(); expect(g().homed).toBe(false)     // the motors turned off while the pen was on the paper
    const n = S.log.length; await A.p.homePen(); expect(g().err).toBe(''); expect(g().aside).toBe(true); expect(g().homed).toBe(false); expect(S.probe).toBe(0)
    const l = S.log.slice(n); expect(l.findIndex(x => /^G1 Z50/.test(x))).toBeLessThan(l.indexOf('G28 X Y')); expect(l).not.toContain('G28'); expect(S.pos[0]).toBe(325)
    await A.p.homePenDown(); expect(g().err).toBe(''); expect(S.probe).toBe(1); expect(g().homed).toBe(true); expect(g().aside).toBe(false)
    expect(S.pos[2]).toBe(50); expect(S.real).toBeCloseTo(0, 1); expect(S.viol).toEqual([])
    await A.p.homePen(); S.pos = [100, 100, 50]; await A.p.homePenDown(); expect(g().err).toMatch(/was moved/); expect(S.probe).toBe(1); await A.p.home(false); expect(g().homed).toBe(true)
  })
  test('blocks: offset, print, motors, emergency stop, restart', async () => {
    S.off = .2; await A.p.jog(1, 0); expect(g().err).toMatch(/offset/); S.off = 0
    S.ps = 'printing'; await A.p.jog(1, 0); expect(g().err).toMatch(/normal print/); S.ps = 'standby'
    await A.p.home(false); S.mot = false; await A.p.poll(); expect(g().err).toMatch(/Home again/); S.mot = true; await A.p.poll(); expect(g().homed).toBe(false); expect(g().pen).toBe(false)
    await A.p.home(false); expect(g().homed).toBe(true); S.born = Date.now(); await A.p.poll(); expect(g().homed).toBe(false)
    await A.p.home(false); await A.p.estop(); await A.p.poll(); expect(g().ready).toBe(false); await A.p.restart(); await A.p.poll(); expect(g().ready).toBe(true); expect(g().homed).toBe(false)
  })
})
