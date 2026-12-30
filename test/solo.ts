import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { LAYOUT, dist, type Line, type Pt } from '../src/core/geo'
import { makeNet, type Net } from '../src/core/net'
import { Printer } from '../src/core/printer'
import type { Runner } from '../src/core/runner'
import { fake } from './fake'

const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
const until = async (f: () => boolean, ms = 25000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw Error('waited too long for ' + f); await wait(20) } }
const ART: Line[] = Array.from({ length: 18 }, (_, i) => Array.from({ length: 41 }, (_, k) => [50 + (4 + i * 3) * Math.cos(k * Math.PI / 20), 80 + (4 + i * 3) * Math.sin(k * Math.PI / 20)] as Pt))

/** The printer draws alone: the same checks for the computer runner and the Android one. */
export const solo = (run: (n: Net) => Runner) => describe('the printer draws on its own', () => {
  const F = fake(35), S = F.S, mem = new Map<string, string>(); let host = ''
  const device = (dev: string, m = new Map<string, string>()) => { const n = makeNet(host); return new Printer({ net: () => n, runner: run(n), dev, step: 20, store: { get: k => m.get(k) ?? null, set: (k, v) => void m.set(k, v) } }) }
  let A: Printer
  const begin = async (lines = ART) => { S.cut = false; await A.toPad(); await A.penSet(); S.down = []; S.low = []; const plan = A.plan(lines, LAYOUT); return plan }
  const whole = (ink: number) => { const r = A.padRect(), len = S.down.filter(d => d.b[1] > r[3] + .02 || d.b[0] < r[0] - .02).reduce((s, d) => s + dist(d.a as Pt, d.b as Pt), 0); expect(Math.abs(len - ink)).toBeLessThan(ink * .01 + 3); expect(S.low).toEqual([]); expect(S.viol).toEqual([]) }
  beforeAll(async () => { host = '127.0.0.1:' + await F.listen(); A = device('pc', mem) })
  afterAll(() => void F.srv.close())

  test('an add-on Klipper rejects is taken back', async () => {
    const old = S.files['config/printer.cfg']; await A.poll(); expect(A.get().solo).toBe(false)
    S.bad = true; await A.install(); expect(A.get().err).toMatch(/did not accept/); expect(S.files['config/printer.cfg']).toBe(old); expect(S.state).toBe('ready'); S.bad = false
  })
  test('setup adds one line, keeps a copy and asks for home', async () => {
    const old = S.files['config/printer.cfg']; await A.home(false); await A.install(); expect(A.get().err).toBe(''); expect(A.get().solo).toBe(true); expect(A.get().homed).toBe(false)
    expect(S.files['config/printer.cfg']).toBe(old.replace('[include MCU', '[include plot_studio.cfg]\n[include MCU')); expect(S.files['config/printer-before-plot-studio.cfg']).toBe(old)
    const now = S.files['config/printer.cfg']; await A.install(); expect(S.files['config/printer.cfg']).toBe(now)                 // a second time changes nothing
    await A.set({ padMode: 'station', padFoam: 3, paperId: 'custom' }); await A.home(false); await A.goBed(305, 20); await A.setPad(); await A.goBed(60, 20); await A.corner('a'); await A.goBed(260, 260); await A.corner('b'); expect(A.get().err).toBe('')
    const r = A.padRect(); S.paper = 6; S.pad = [r[0] - 1, r[1] - 1, r[2] + 1, r[3] + 1]
  })
  test('the network is lost for most of the drawing and the drawing is still whole', async () => {
    const plan = await begin(), done = A.draw(plan); await until(() => S.solo > 3); S.cut = true; await until(() => A.get().job!.off); expect(A.get().job!.state).toBe('running'); expect(A.get().online).toBe(false)
    await until(() => S.h.run === 2); S.cut = false; await done
    expect(A.get().err).toBe(''); expect(A.get().job!.state).toBe('done'); expect(A.get().online).toBe(true); expect(S.pos[2]).toBeGreaterThanOrEqual(106); whole(plan.ink)
  }, 40000)
  test('the app is closed; another device sees the drawing and pauses it, and the reopened app resumes it', async () => {
    const plan = await begin(); void A.draw(plan); await until(() => S.solo > 3 && S.h.run === 1 && S.h.i > 3); S.cut = true; const old = A; await wait(100)
    // the old app is gone for good: it never sees the printer again
    ;(old as any).env.net = () => ({ get: () => new Promise(() => {}), post: () => new Promise(() => {}) }); (S.db.live as any).busy = null; S.cut = false
    const B = device('tel'); await B.poll(); expect(B.get().other?.name).toBe('Plotting'); expect(B.get().other!.n).toBeGreaterThan(5); await B.jog(5, 0); expect(B.get().err).toMatch(/Another device/)
    await B.pause(); expect(S.h.run).toBe(3); expect(S.pos[2]).toBeGreaterThan(100); await B.poll(); expect(B.get().other).toBeNull()
    A = device('pc', mem); await A.poll(); await until(() => A.get().busy === null); expect(A.get().job!.state).toBe('paused'); expect(A.get().job!.pct).toBeGreaterThan(0); expect(A.get().homed).toBe(true)
    await A.resume(); expect(A.get().err).toBe(''); expect(A.get().job!.state).toBe('done'); whole(plan.ink)
  }, 40000)
  test('the app is closed and reopened while the printer still draws; pressure and pace work', async () => {
    const plan = await begin(); void A.draw(plan); await until(() => S.h.run === 1 && S.h.i > 2); A = device('pc', mem); await A.poll(); expect(A.get().busy).toBe('Plotting')
    await A.setPress(.7); await A.setPace(150); expect(S.pace).toBe(150); await until(() => A.get().busy === null)
    expect(A.get().job!.state).toBe('done'); whole(plan.ink); expect(Math.min(...S.down.slice(-20).map(d => d.b[2]))).toBeCloseTo(S.paper - .7, 1); expect(S.pace).toBe(100); await A.stop(); expect(A.get().job).toBeNull()
  }, 40000)
  test('pause without network waits, stop ends it, a printer error raises the pen', async () => {
    let plan = await begin(), d = A.draw(plan); await until(() => S.h.run === 1 && S.h.i > 1); S.cut = true; await A.pause(); await wait(300); expect(S.h.run).toBe(1); S.cut = false; await d; expect(A.get().job!.state).toBe('paused'); expect(S.pos[2]).toBeGreaterThan(100)
    d = A.resume(); await until(() => S.h.run === 1 && S.h.i > 1); await A.stop(); await d; expect(A.get().job).toBeNull(); expect(S.h.run).toBe(4); expect(S.pos[2]).toBeGreaterThan(100)
    plan = await begin(); d = A.draw(plan); await until(() => S.h.run === 1 && S.h.i > 2); S.drop = 1; await d; expect(A.get().err).toMatch(/middle of the drawing/); expect(A.get().job!.state).toBe('paused'); expect(S.pos[2]).toBeGreaterThan(8)
    await A.resume(); expect(A.get().job!.state).toBe('done')
  }, 60000)
  test('a restarted printer has no drawing, and an emergency stop clears it', async () => {
    let d = A.draw(await begin()); await until(() => S.h.run === 1 && S.h.i > 1); S.h = { ...S.h, job: '', run: 0, d: {} }; const z = S.log.length; await d; expect(A.get().err).toMatch(/no longer has/); expect(S.log.length).toBeLessThan(z + 60)
    await A.stop(); d = A.draw(await begin()); await until(() => S.h.run === 1 && S.h.i > 1); await A.estop(); await d; expect(A.get().job).toBeNull(); expect(A.get().ready).toBe(false); await A.restart(); await A.poll(); expect(A.get().homed).toBe(false); expect(A.get().other).toBeNull()
  }, 40000)
})
