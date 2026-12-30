/** A fake Moonraker/Klipper: remembers the position, measures the path and reports errors like the real one. `node test/fake.ts 7300 20` */
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'

export interface Seg { a: number[]; b: number[]; f: number }
export function fake(speed = 60) {
  const S = {
    state: 'ready', mot: false, pos: [110, 110, 0], off: 0, ps: 'standby', log: [] as string[], down: [] as Seg[], viol: [] as string[], low: [] as Seg[],
    home: 0, mesh: null as any, meshCmd: '', drop: 0, pace: 100, idle: 3600, t0: Date.now() - 2_000_000, born: Date.now() - 1_990_000, paper: 6, pad: null as null | number[], padZ: 9, db: {} as Record<string, unknown>, shot: '', homed: '', real: 0, file: '', probe: 0,
    cut: false, files: { 'config/printer.cfg': '# my printer\n\n[include MCU_ID.cfg]\n[printer]\nkinematics: cartesian\n' } as Record<string, string>, h: null as any, bad: false, solo: 0, busy: 0,
  }
  const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
  const touches = (p: number[]) => S.pad && p[0] > S.pad[0] && p[0] < S.pad[2] && p[1] > S.pad[1] && p[1] < S.pad[3] ? S.padZ : S.paper
  /** The add-on from src/core/solo.ts, the way Klipper would run it. */
  async function addon(l: string) {
    const h = S.h, p = Object.fromEntries([...l.matchAll(/([A-Z]+)=(?:"([^"]*)"|(\S+))/g)].map(m => [m[1], m[2] ?? m[3]]))
    if (!h) throw Error('Unknown command:"_PLOT_STUDIO"')
    if (p.STEP) {
      if (h.run !== 1 || h.i >= h.n) return
      const g = h.d[h.i]; delete h.d[h.i]; S.solo++; await run(g.replaceAll('|', '\n')); h.i++; h.b = (Date.now() - S.born) / 1000
      if (h.i < h.n) step(); else h.run = 2
    } else if (p.JOB) { if (h.run === 1) throw Error('A drawing is already running'); Object.assign(h, { job: p.JOB, run: 0, i: 0, n: 0, d: {} }) }
    else if (p.ID !== h.job) throw Error('The printer no longer has this drawing')
    else if (p.K) { if (h.run < 2 && +p.K >= h.i) h.d[p.K] = p.G }
    else if (p.START) { if (h.run === 0) { if (Object.keys(h.d).length !== +p.START) throw Error('The drawing did not arrive whole'); Object.assign(h, { n: +p.START, run: 1, a: (Date.now() - S.born) / 1000 }); h.b = h.a; step() } }
    else if (p.HALT && h.run < 2) Object.assign(h, { d: {}, run: +p.HALT })
  }
  const step = () => { q = q.then(() => run('_PLOT_STUDIO STEP=1')).catch(() => {}) }
  let q: Promise<unknown> = Promise.resolve()
  async function run(script: string) {
    if (S.state !== 'ready') throw Error('Klipper host shutdown')
    if (S.drop > 0 && --S.drop === 0) throw Error('Lost communication with MCU')
    let tm = 0
    for (const l of script.split('\n')) {
      if (l.startsWith('_PLOT_STUDIO')) { await addon(l); continue }
      S.log.push(l)
      if (l === 'G28') { await sleep(300); S.pos = [201.16, 133.34, 5]; S.mot = true; S.home++; S.homed = 'xyz'; S.real = 0 }
      else if (l === 'G28 X Y') { await sleep(150); if (S.pos[2] + S.real < 30) S.viol.push('Home X Y too low'); S.pos = [-10, 0, S.pos[2]]; S.mot = true; S.homed = 'xyz' }
      else if (/^SET_KINEMATIC_POSITION Z=/.test(l)) { const z = +l.match(/Z=([\d.]+)/)![1]; S.real += S.pos[2] - z; S.pos = [S.pos[0], S.pos[1], z]; S.mot = true; S.homed = 'xyz' }
      else if (l === 'PROBE PROBE_SPEED=5 SAMPLES=1') {                   // the pen must hang right of the bed and the probe must be over it
        await sleep(200); S.probe++; const [x, y] = S.pos
        if (x + 35 < 335) S.viol.push('pen hits the bed'); if (x - 36.16 > 318 || y + 31.66 > 318) S.viol.push('probe off the bed')
        S.pos = [x, y, .5 - S.real]
      }
      else if (l.startsWith('BED_MESH_CALIBRATE')) {
        await sleep(150); S.meshCmd = l; const [x0, y0, x1, y1] = [...l.matchAll(/M(?:IN|AX)=([\d.]+),([\d.]+)/g)].flatMap(m => [+m[1], +m[2]])
        S.mesh = { plot_studio: { mesh_params: { min_x: x0, max_x: x1, min_y: y0, max_y: y1 }, points: Array.from({ length: 6 }, (_, j) => Array.from({ length: 6 }, (_, i) => .01 * i + .02 * j)) } }
      } else if (l.startsWith('G1 ')) {
        if (!/^G1( [XYZ]-?\d+(\.\d+)?)+ F\d+$/.test(l)) S.viol.push('format ' + l)
        const p = [...S.pos]
        for (const [, a, v] of l.matchAll(/([XYZ])(-?[\d.]+)/g)) p['XYZ'.indexOf(a)] = +v
        if (!(p[0] >= -12 && p[0] <= 331 && p[1] >= -2 && p[1] <= 331 && p[2] >= -5 && p[2] <= 482)) throw Error('Move out of range: ' + l)
        if (!S.mot) S.viol.push('move without home ' + l)
        const f = +l.match(/F(\d+)/)![1] / 60, d = Math.hypot(p[0] - S.pos[0], p[1] - S.pos[1], p[2] - S.pos[2]), xy = Math.hypot(p[0] - S.pos[0], p[1] - S.pos[1])
        tm += d / f / (S.pace / 100)
        if (xy > .001) { const s = { a: S.pos, b: p, f }; if (p[2] < touches(p) + .1 && S.pos[2] < touches(S.pos) + .1) S.down.push(s); else if (Math.min(p[2], S.pos[2]) < Math.max(S.paper, S.pad ? S.padZ : 0) + 1.5) S.low.push(s) }
        S.pos = p
      } else if (/^M220 S(\d+)$/.test(l)) S.pace = +l.slice(6)
      else if (l.startsWith('SET_IDLE_TIMEOUT TIMEOUT=')) S.idle = +l.split('=')[1]
      else if (!['G90', 'BED_MESH_CLEAR', 'M400', 'M104 S0', 'M140 S0'].includes(l) && !/^M204 S\d+$/.test(l)) S.viol.push('unknown ' + l)
    }
    S.busy++; await sleep(tm / speed * 1000); S.busy--
  }
  const cfg = { stepper_x: { position_min: -12, position_max: 331 }, stepper_y: { position_min: -2, position_max: 331 }, stepper_z: { position_max: 482.5 }, force_move: { enable_force_move: true }, safe_z_home: { home_xy_position: [201.16, 133.34] }, 'probe_eddy_current btt_eddy': { x_offset: -36.16, y_offset: 31.66, z_offset: .5 }, bed_mesh: { mesh_min: [20, 32], mesh_max: [292, 300] } }
  const srv = createServer(async (rq, rs) => {
    const out = (c: number, b: unknown, t = 'application/json') => { rs.writeHead(c, { 'Content-Type': t, 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }); rs.end(Buffer.isBuffer(b) ? b : JSON.stringify(b)) }
    const ok = (r: unknown) => out(200, { result: r }), u = new URL(rq.url!, 'http://x')
    if (rq.method === 'OPTIONS') return out(200, {})
    if (S.cut && !u.pathname.startsWith('/_')) return void rq.socket.destroy()
    let t = ''; for await (const c of rq) t += c
    if (u.pathname === '/server/files/upload') { const root = t.match(/name="root"\r\n\r\n(\w+)/)![1], m = t.match(/filename="([^"]+)"\r\nContent-Type: [^\r]+\r\n\r\n([^]*?)\r\n--/)!; S.files[`${root}/${m[1]}`] = m[2]; return out(201, { item: { path: m[1], root } }) }
    const b = t ? JSON.parse(t) : {}
    if (u.pathname === '/server/files/copy') { S.files[b.dest] = S.files[b.source]; return ok({}) }
    if (u.pathname.startsWith('/server/files/')) { const f = S.files[u.pathname.slice(14)]; if (f === undefined) return out(404, {}); rs.writeHead(200, { 'Access-Control-Allow-Origin': '*' }); return void rs.end(f) }
    if (u.pathname === '/_s') return out(200, S)
    if (u.pathname === '/_set') { Object.assign(S, b); return out(200, {}) }
    if (u.pathname.startsWith('/webcam')) return S.shot ? out(200, readFileSync(S.shot), 'image/jpeg') : out(404, {})
    if (u.pathname === '/server/info') return ok({ klippy_state: S.state, moonraker_version: 'fake' })
    if (u.pathname === '/printer/info') return ok({ hostname: 'fake', state: S.state })
    if (u.pathname === '/server/webcams/list') return ok({ webcams: [{ name: 'cam', enabled: true, snapshot_url: '/webcam/?action=snapshot', stream_url: '/webcam/?action=stream' }] })
    if (u.pathname === '/server/database/item') {
      const k = rq.method === 'GET' ? u.searchParams.get('key')! : b.key
      if (rq.method === 'GET') return k in S.db ? ok({ value: S.db[k] }) : out(404, { error: { code: 404, message: 'Key not found' } })
      S.db[k] = b.value; return ok({ value: b.value })
    }
    if (u.pathname === '/printer/objects/query') {
      if (u.search.includes('configfile')) return ok({ status: { configfile: { settings: cfg } } })
      if (u.search === '?bed_mesh') return ok({ status: { bed_mesh: { profiles: S.mesh ?? {} } } })
      const now = Date.now()
      return ok({ eventtime: (now - S.t0) / 1000, status: {
        webhooks: { state: S.state, state_message: '' }, print_stats: { state: S.ps, filename: S.file, total_duration: 0 }, toolhead: { homed_axes: S.homed, estimated_print_time: (now - S.born) / 1000, print_time: (now - S.born) / 1000 + (S.busy ? 1 : 0) }, 'gcode_macro _PLOT_STUDIO': S.h ? { ...S.h, d: undefined } : {},
        stepper_enable: { steppers: { stepper_x: S.mot, stepper_y: S.mot, stepper_z: S.mot } }, gcode_move: { gcode_position: [...S.pos, 0], homing_origin: [0, 0, S.off, 0], speed_factor: S.pace / 100 } } })
    }
    if (u.pathname === '/printer/emergency_stop') { S.state = 'shutdown'; S.mot = false; S.homed = ''; return ok('ok') }
    if (u.pathname === '/printer/firmware_restart') {
      const on = /^\[include plot_studio\.cfg\]/m.test(S.files['config/printer.cfg']) && 'config/plot_studio.cfg' in S.files; S.h = on && !S.bad ? { v: 1, job: '', run: 0, i: 0, n: 0, a: 0, b: 0, d: {} } : null
      if (on && S.bad) { S.state = 'error'; return ok('ok') }
      Object.assign(S, { state: 'ready', mot: false, homed: '', real: 0, born: Date.now(), pos: [110, 110, 0] }); return ok('ok') }
    if (u.pathname === '/printer/gcode/script') {
      const p = q.then(() => run(b.script)); q = p.catch(() => {})
      return p.then(() => ok('ok'), e => out(400, { error: { code: 400, message: `{'error': 'WebRequestError', 'message': '${e.message}'}` } }))
    }
    out(404, { error: { code: 404, message: 'Not Found' } })
  })
  return { S, srv, listen: (port = 0) => new Promise<number>(r => srv.listen(port, '127.0.0.1', () => r((srv.address() as any).port))) }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const f = fake(+(process.argv[3] ?? 20)); f.S.shot = process.argv[4] ?? ''
  console.log('fake printer at', await f.listen(+(process.argv[2] ?? 7300)))
}
