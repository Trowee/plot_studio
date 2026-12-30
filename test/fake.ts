/** A fake Moonraker/Klipper: remembers the position, measures the path and reports errors like the real one. `node test/fake.ts 7300 20` */
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'

export interface Seg { a: number[]; b: number[]; f: number }
export function fake(speed = 60) {
  const S = {
    state: 'ready', mot: false, pos: [110, 110, 0], off: 0, ps: 'standby', log: [] as string[], down: [] as Seg[], viol: [] as string[], low: [] as Seg[],
    home: 0, mesh: null as any, meshCmd: '', drop: 0, pace: 100, idle: 3600, t0: Date.now() - 2_000_000, born: Date.now() - 1_990_000, paper: 6, pad: null as null | number[], padZ: 9, db: {} as Record<string, unknown>, shot: '', homed: '', real: 0, file: '', probe: 0,
  }
  const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
  const touches = (p: number[]) => S.pad && p[0] > S.pad[0] && p[0] < S.pad[2] && p[1] > S.pad[1] && p[1] < S.pad[3] ? S.padZ : S.paper
  async function run(script: string) {
    if (S.state !== 'ready') throw Error('Klipper host shutdown')
    if (S.drop > 0 && --S.drop === 0) throw Error('Lost communication with MCU')
    let tm = 0
    for (const l of script.split('\n')) {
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
    await sleep(tm / speed * 1000)
  }
  const cfg = { stepper_x: { position_min: -12, position_max: 331 }, stepper_y: { position_min: -2, position_max: 331 }, stepper_z: { position_max: 482.5 }, force_move: { enable_force_move: true }, safe_z_home: { home_xy_position: [201.16, 133.34] }, 'probe_eddy_current btt_eddy': { x_offset: -36.16, y_offset: 31.66, z_offset: .5 }, bed_mesh: { mesh_min: [20, 32], mesh_max: [292, 300] } }
  let q: Promise<unknown> = Promise.resolve()
  const srv = createServer(async (rq, rs) => {
    const out = (c: number, b: unknown, t = 'application/json') => { rs.writeHead(c, { 'Content-Type': t, 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }); rs.end(Buffer.isBuffer(b) ? b : JSON.stringify(b)) }
    const ok = (r: unknown) => out(200, { result: r }), u = new URL(rq.url!, 'http://x')
    if (rq.method === 'OPTIONS') return out(200, {})
    let t = ''; for await (const c of rq) t += c
    const b = t ? JSON.parse(t) : {}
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
        webhooks: { state: S.state, state_message: '' }, print_stats: { state: S.ps, filename: S.file, total_duration: 0 }, toolhead: { homed_axes: S.homed, estimated_print_time: (now - S.born) / 1000 },
        stepper_enable: { steppers: { stepper_x: S.mot, stepper_y: S.mot, stepper_z: S.mot } }, gcode_move: { gcode_position: [...S.pos, 0], homing_origin: [0, 0, S.off, 0], speed_factor: S.pace / 100 } } })
    }
    if (u.pathname === '/printer/emergency_stop') { S.state = 'shutdown'; S.mot = false; S.homed = ''; return ok('ok') }
    if (u.pathname === '/printer/firmware_restart') { Object.assign(S, { state: 'ready', mot: false, homed: '', real: 0, born: Date.now(), pos: [110, 110, 0] }); return ok('ok') }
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
