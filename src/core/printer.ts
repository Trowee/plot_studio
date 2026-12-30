import { Stop, dist, makePlan, type Layout, type Line, type Plan, type Pt, type Rect } from './geo'
import { baseUrl, type Net } from './net'
import { Q, blocked, type Job, type Runner, type RunStatus } from './runner'
import { CFG, FILE, count, halt, helper, include, included, type Helper } from './solo'
import { num, t } from './i18n'
import { DEFAULTS, PAPERS, RANGE, SPEEDS, paperSize, readSettings, type Settings } from './settings'

const BASE = 6            // nozzle above the surface when the pen tip touches the paper (mm)
const RISE = 50, EDGE = 332  // lift before homing; everything right of this point is off the bed
const PARK = 100          // pen tip above the bed when the drawing is finished
const Z_F = 600, ROWS = 5, CHUNK = 24, SPAN = 150, SQ_PAD = 2
/** What the head covers around the nozzle when it is low (left, front, right, back), with the Eddy probe and the holder. */
const HEAD: Rect = [-60, -40, 55, 55]
const DB = '/server/database/item'

export interface Machine { lim: Rect; home: Pt; probe: Pt; mesh: Rect | null; eddy: boolean; zmax: number; force: boolean; trip: number }
interface Busy { name: string; dev: string; t: number; run?: string; i?: number; n?: number }
interface Live { sid: number; homed: boolean; pen: boolean; pos: Pt | number[]; busy: Busy | null; print?: string }
export interface JobView { plan: Plan; line: number; state: 'running' | 'paused' | 'done'; ms: number; pct: number; solo: boolean; off: boolean; sent: number | null }
export interface Snap {
  online: boolean; neterr: string; ready: boolean; kmsg: string; homed: boolean; pen: boolean; atPad: boolean; pos: number[]
  busy: string | null; other: Busy | null; want: string | null; msg: string; err: string; s: Settings; job: JobView | null; m: Machine | null; pace: number
  /** The head is parked on the right, waiting for a yes that the pen hangs off the bed. */
  aside: boolean; penHome: string
  /** The add-on is on the printer, so it draws without the app. */
  solo: boolean
}
export interface Env { net: () => Net; runner: Runner; dev: string; step?: number; store?: { get(k: string): string | null; set(k: string, v: string): void } }

const hit = (a: Rect, b: Rect) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]
const r2 = (v: number) => Math.round(v * 100) / 100

/** Where the foam is on the bed (the pen is offset from the nozzle by dx, dy). */
export function padOnBed(s: Settings): Rect | null {
  if (!s.pad) return null
  const h = s.padSize / 2 + 3, x = s.pad[0] + s.dx, y = s.pad[1] + s.dy
  return [x - h, y - h, x + h, y + h]
}
const headAt = (x: number, y: number): Rect => [x + HEAD[0], y + HEAD[1], x + HEAD[2], y + HEAD[3]]

/** Where to home Z: 160,160, or the center of a smaller bed. */
const mid = (m: Machine): Pt => [Math.min(160, (m.lim[0] + m.lim[2]) / 2), Math.min(160, (m.lim[1] + m.lim[3]) / 2)]

/** Why the foam cannot stay stuck at that place, or empty. */
export function padProblem(s: Settings, m: Machine): string {
  const p = padOnBed(s)
  if (!p) return ''
  if (hit(headAt(m.home[0], m.home[1]), p) || hit(headAt(...mid(m)), p)) return t('The foam is too close to where the head comes down to home. Move it closer to the corner')
  if (s.paper && hit([s.paper[0] + s.dx, s.paper[1] + s.dy, s.paper[2] + s.dx, s.paper[3] + s.dy], p)) return t('The foam is under the paper. Move the paper or the foam')
  return ''
}

/** Bed mesh area, shortened so the head never passes low over the foam. */
export function meshArea(s: Settings, m: Machine): Rect | null {
  if (!m.mesh) return null
  const p = s.padMode === 'station' ? padOnBed(s) : null, a = m.mesh
  if (!p) return a
  const n: Rect = [a[0] - m.probe[0], a[1] - m.probe[1], a[2] - m.probe[0], a[3] - m.probe[1]]          // nozzle path
  if (!hit([n[0] + HEAD[0], n[1] + HEAD[1], n[2] + HEAD[2], n[3] + HEAD[3]], p)) return a
  const cut: Rect[] = [
    [p[2] - HEAD[0], n[1], n[2], n[3]], [n[0], n[1], p[0] - HEAD[2], n[3]],
    [n[0], p[3] - HEAD[1], n[2], n[3]], [n[0], n[1], n[2], p[1] - HEAD[3]],
  ]
  const size = (r: Rect) => r[2] - r[0] < 100 || r[3] - r[1] < 100 ? 0 : (r[2] - r[0]) * (r[3] - r[1])
  const b = cut.sort((x, y) => size(y) - size(x))[0]
  return size(b) ? [Math.ceil(b[0] + m.probe[0]), Math.ceil(b[1] + m.probe[1]), Math.floor(b[2] + m.probe[0]), Math.floor(b[3] + m.probe[1])] : null
}

/** The pen square on the paper, in mm from the bottom left corner. */
export function squareRect(s: Settings, W: number, H: number): Rect {
  const q = s.square, x = s.corner[1] === 'l' ? 3 : W - 3 - q, y = s.corner[0] === 'b' ? 3 : H - 3 - q
  return [x, y, x + q, y + q]
}

export class Printer {
  s: Settings = { ...DEFAULTS }
  m: Machine | null = null
  private st: any = null
  private live: Live | null = null
  private online = false; private neterr = ''; private aside = false; private print = ''; private trust = false; private pen = false; private atPad = false
  private busy: string | null = null; private want: string | null = null; private msg = ''; private err = ''; private pace = 100
  private job: { plan: Plan; run: string; i: number; ends: number[]; state: JobView['state']; ms: number; base: number; start: number; solo: boolean; off: boolean; sent: number | null } | null = null
  private listeners = new Set<() => void>(); private snapshot!: Snap; private loaded = false; private polling = false
  constructor(private env: Env) {
    try { const c = env.store?.get('config'), old = env.store?.get('settings'); this.s = readSettings(c && JSON.parse(c), old && JSON.parse(old)) ?? this.s } catch { /* a broken record does not matter */ }
    this.emit()
  }
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f) } }
  get = () => this.snapshot
  private emit() {
    const j = this.job, other = this.other()
    this.snapshot = {
      online: this.online, neterr: this.neterr, ready: this.st?.webhooks.state === 'ready', kmsg: this.st?.webhooks.state_message ?? '', homed: this.trust, pen: this.pen, atPad: this.atPad,
      pos: this.pos(), busy: this.busy, other, want: this.want, msg: this.msg, err: this.err, s: this.s, m: this.m, pace: this.pace, aside: this.aside, penHome: this.m ? this.sidePoint(true) as string : '', solo: !!this.help(),
      job: j && { plan: j.plan, line: j.i ? j.ends[j.i - 1] : 0, state: j.state, ms: j.base + j.ms, pct: Math.round(100 * j.i / Math.max(1, j.ends.length)), solo: j.solo, off: j.off, sent: j.sent },
    }
    this.listeners.forEach(f => f())
  }
  // ---------------------------------------------------------------- connection
  private net() { return this.env.net() }
  private pos(): number[] { return this.st ? this.st.gcode_move.gcode_position.slice(0, 3).map(r2) : [0, 0, 0] }
  private send(...g: string[]) { return this.net().post('/printer/gcode/script', { script: g.join('\n') }, 420000) }
  private help(): Helper | null { return helper(this.st) }
  /** Someone else is using the printer: another device, or a drawing the printer does alone and this device knows nothing about. */
  private other(): Busy | null {
    const b = this.live?.busy, h = this.help()
    if (b && b.dev !== this.env.dev && this.st && Math.abs(this.now - b.t) < 15) return b
    return h?.run === 1 && this.st.webhooks.state === 'ready' && h.job !== this.job?.run ? { name: 'Plotting', dev: '', t: this.now, run: h.job, i: Math.max(0, h.i - 1), n: h.n - 2 } : null
  }
  private now = 0
  private sid = 0

  /** New printer address: nothing old applies. */
  reset() { this.st = null; this.live = null; this.m = null; this.loaded = false; this.trust = this.pen = this.atPad = this.aside = this.online = false; this.job = null; this.err = this.msg = this.neterr = ''; this.emit() }

  private async load() {
    const c = (await this.net().get('/printer/objects/query?configfile=settings')).status.configfile.settings
    const pk = Object.keys(c).find(k => /^(probe|bltouch|probe_eddy_current)\b/.test(k)), p = pk ? c[pk] : null, bm = c.bed_mesh
    const two = (v: any, d: Pt): Pt => Array.isArray(v) ? [+v[0], +v[1]] : typeof v === 'string' ? v.split(',').map(Number) as Pt : d
    const x = c.stepper_x, y = c.stepper_y
    const a = bm && two(bm.mesh_min, [0, 0]), b = bm && two(bm.mesh_max, [0, 0])
    this.m = {
      lim: [Math.max(0, x.position_min), Math.max(0, y.position_min), x.position_max - 6, y.position_max - 6],
      home: two(c.safe_z_home?.home_xy_position, [(x.position_max) / 2, (y.position_max) / 2]),
      probe: [+(p?.x_offset ?? 0), +(p?.y_offset ?? 0)], mesh: bm ? [a[0], a[1], b[0], b[1]] : null, eddy: /eddy/.test(pk ?? ''),
      zmax: +(c.stepper_z?.position_max ?? 200), force: !!c.force_move?.enable_force_move, trip: +(p?.descend_z ?? p?.z_offset ?? 0),
    }
    await this.loadSettings()
    this.loaded = true
  }
  private async loadSettings() { const c = await this.item('config'); this.s = readSettings(c, c ? null : await this.item('settings')) ?? this.s }
  private async item(key: string) {
    try { return (await this.net().get(`${DB}?namespace=plot_studio&key=${key}`)).value } catch (e: any) { if (e?.status === 404) return null; throw e }
  }
  private put(key: string, value: unknown) { return this.net().post(DB, { namespace: 'plot_studio', key, value }, 8000) }
  private async save() {
    this.env.store?.set('config', JSON.stringify(this.s)); this.emit()
    if (this.online) await this.put('config', this.s)
  }
  private async publish(busy: Busy | null = null, force = false) {
    if (!force && this.other()) return                                   // leave the record of a device that is working right now alone
    this.live = { sid: this.sid, homed: this.trust, pen: this.pen, pos: this.pos(), busy, print: this.print }
    await this.put('live', this.live)
  }

  /**
   * Reads the printer and decides whether the position can be trusted. Moving from Fluidd or the printer screen is fine:
   * Klipper knows where the head is until the motors turn off or it restarts.
   */
  private async read() {
    const r = await this.net().get(Q), st = r.status, now = r.eventtime as number, sid = now - st.toolhead.estimated_print_time
    const e = st.stepper_enable.steppers, on = !!(e.stepper_x && e.stepper_y && e.stepper_z) && st.webhooks.state === 'ready' && /x.*y.*z/.test(st.toolhead.homed_axes ?? 'xyz')
    const had = this.trust, ps = st.print_stats, print = `${ps.filename ?? ''}|${Math.round(ps.total_duration ?? 0)}`
    if (had && sid - this.sid > 2) this.trust = false                                       // the printer restarted in the meantime
    if (!on) this.trust = false
    if (this.print && print !== this.print) this.pen = this.atPad = false                   // there was a normal print in between, so the pen was surely taken out
    this.print = print; this.st = st; this.now = now; this.sid = sid; this.online = true; this.neterr = ''
    if (st.webhooks.state !== 'ready') this.aside = false
    if (this.busy !== t('Home') && !this.trust) {
      this.pen = false; this.atPad = false
      if (had) { this.err = t('The motors turned off or the printer restarted. Home again, the pen can stay in'); await this.publish().catch(() => {}) }
    }
    return { on }
  }
  async poll() {
    if (this.polling) return
    this.polling = true
    try {
      if (!this.loaded) await this.load()
      const wasOther = this.other(), { on } = await this.read()
      if (!this.busy) {
        const l = await this.item('live') as Live | null
        this.live = l
        const fresh = l?.busy && l.busy.dev !== this.env.dev && Math.abs(this.now - l.busy.t) < 15
        if (l && on && Math.abs(l.sid - this.sid) < 5 && l.homed) { this.trust = true; this.pen = l.pen && (!l.print || l.print === this.print) }
        else if (l && !l.homed && !fresh) { this.trust = false; this.pen = false }
        if (wasOther || fresh) await this.loadSettings()
        await this.restore()
      }
    } catch (e: any) { this.online = false; this.neterr = e instanceof Stop ? e.message : t('Unexpected answer from the printer') }
    finally { this.polling = false; this.emit() }
  }
  private async check(homed = true) {
    if (!this.loaded) await this.load()
    await this.read()
    const l = await this.item('live') as Live | null
    if (l) this.live = l
    const o = this.other()
    if (o) throw new Stop(t('Another device is using the printer ({0})', t(o.name)))
    if (this.st.webhooks.state !== 'ready') throw new Stop(t('The printer is not ready. Press Restart'))
    if (['printing', 'paused'].includes(this.st.print_stats.state)) throw new Stop(t('A normal print is running'))
    if (!homed) return
    if (!this.trust) throw new Stop(t('The printer does not know where the head is. Home it first'))
    const b = blocked(this.st)
    if (b) throw new Stop(t(b))
  }

  /** Puts the add-on on the printer: a small file, one line in printer.cfg (a copy is kept) and a restart. If Klipper does not like it, everything goes back. */
  install() {
    return this.run('Setting up', async () => {
      await this.check(false)
      const net = this.net(), main = 'config/printer.cfg', safe = 'config/printer-before-plot-studio.cfg', read = () => net.text('/server/files/' + main)
      const old = await read(), has = included(old), next = has ? old : include(old)
      if (!/^\[/m.test(old) || old.includes('\uFFFD')) throw new Stop(t('The printer settings could not be read, so nothing was changed'))
      const back = async () => { if (!has) await net.post('/server/files/copy', { source: safe, dest: main }) }
      await net.upload('config', FILE, CFG)
      if (!has) {
        await net.post('/server/files/copy', { source: main, dest: safe })
        await net.upload('config', 'printer.cfg', next)
        if (await read() !== next) { await back(); throw new Stop(t('The printer settings could not be saved, so nothing was changed')) }
      }
      this.trust = this.pen = this.atPad = this.aside = false; this.job = null; this.keep()
      const boot = async () => {
        await net.post('/printer/firmware_restart', {}, 30000).catch(() => {})
        for (let n = 0; n < 90; n++) {
          await new Promise(f => setTimeout(f, this.env.step ?? 1000))
          const s = (await net.get('/server/info').catch(() => null))?.klippy_state
          if (s === 'error') return false
          if (s === 'ready' && helper((await net.get(Q).catch(() => null))?.status)) return true
        }
        return false
      }
      if (!await boot()) { await back(); await net.post('/printer/firmware_restart', {}, 30000).catch(() => {}); throw new Stop(t('The printer did not accept the add-on. The old settings are back')) }
      this.msg = t('Ready. From now on the printer draws on its own. Home it again')
    })
  }

  // ---------------------------------------------------------------- heights and points
  private station() { return this.s.padMode === 'station' }
  padTouch() { return BASE + (this.station() ? this.s.padFoam : this.s.foam) }
  paperTouch() { return BASE + this.s.foam }
  private up() { return Math.max(this.padTouch(), this.paperTouch()) + this.s.lift }
  padRect(): Rect {
    if (this.station()) {
      if (!this.s.pad) throw new Stop(t('Show where the foam is first'))
      const h = this.s.padSize / 2, [x, y] = this.s.pad
      return [x - h, y - h, x + h, y + h]
    }
    if (!this.s.paper) throw new Stop(t('Show where the paper is first'))
    const p = this.s.paper, r = squareRect(this.s, p[2] - p[0], p[3] - p[1])
    return [p[0] + r[0], p[1] + r[1], p[0] + r[2], p[1] + r[3]]
  }
  private mesh(x: number, y: number) {
    const m = this.s.mesh
    if (!this.s.level || !m) return 0
    let ref: Rect
    try { ref = this.padRect() } catch { return 0 }
    const at = (x: number, y: number) => {
      const z = m.points, nx = z[0].length, ny = z.length, cl = (v: number, n: number) => Math.min(Math.max(v, 0), n - 1)
      let u = cl((x + this.s.dx - m.min[0]) / (m.max[0] - m.min[0]) * (nx - 1), nx), v = cl((y + this.s.dy - m.min[1]) / (m.max[1] - m.min[1]) * (ny - 1), ny)
      const i = Math.min(Math.floor(u), nx - 2), j = Math.min(Math.floor(v), ny - 2); u -= i; v -= j
      return (z[j][i] * (1 - u) + z[j][i + 1] * u) * (1 - v) + (z[j + 1][i] * (1 - u) + z[j + 1][i + 1] * u) * v
    }
    return Math.max(-.6, Math.min(.6, at(x, y) - at((ref[0] + ref[2]) / 2, (ref[1] + ref[3]) / 2)))      // the pen was set on the pen square, that is zero
  }
  private g(x: number, y: number, f: number, z?: number) {
    const L = this.m!.lim
    if (!(x >= L[0] - .01 && x <= L[2] + .01 && y >= L[1] - .01 && y <= L[3] + .01)) throw new Stop(t('Point X{0} Y{1} is off the bed', Math.round(x), Math.round(y)))
    if (z === undefined) return `G1 X${x.toFixed(2)} Y${y.toFixed(2)} F${Math.round(f * 60)}`
    z += this.mesh(x, y)
    if (!(z >= 3 + this.s.foam)) throw new Stop(t('The nozzle would be too low. Reduce the pressure'))
    return `G1 X${x.toFixed(2)} Y${y.toFixed(2)} Z${z.toFixed(3)} F${Math.round(f * 60)}`
  }
  private zup(extra = 0) { return `G1 Z${(this.up() + extra).toFixed(2)} F${Z_F}` }
  private head() { return ['G90', 'BED_MESH_CLEAR', 'M220 S100', `M204 S${Math.round(this.s.accel)}`] }
  private raise() { return [...this.head(), ...(this.pos()[2] < this.up() - .01 ? [this.zup()] : [])] }
  private parkG() { const L = this.m!.lim; return ['G90', 'M220 S100', `G1 Z${Math.min(this.m!.zmax - 5, Math.max(this.up() + 10, BASE + PARK)).toFixed(2)} F${Z_F}`, this.g(L[0] + 5, Math.min(300, L[3]), this.s.travel), 'M400'].join('\n') }

  // ---------------------------------------------------------------- running
  private async run(name: string, fn: () => Promise<void>) {
    if (this.busy) throw new Stop(t('Please wait, still running: {0}', t(this.busy)))
    this.busy = name; this.err = this.msg = ''; this.emit()
    const beat = setInterval(() => {                                    // the other device sees that the printer is busy
      if (name !== 'Plotting') void this.net().get(Q).then(q => { this.now = q.eventtime; return this.busy === name ? this.publish({ name, dev: this.env.dev, t: this.now }) : undefined }).catch(() => {})
    }, 5000)
    try { await fn(); await this.read() }
    catch (e: any) { this.err = e instanceof Stop ? e.message : t('App error: {0}', e?.message ?? String(e)) }
    finally { clearInterval(beat); this.busy = null; await this.publish().catch(() => {}); this.emit() }
    return !this.err
  }
  /** Raises the head even when the printer does not know where it is, so the pen is not dragged while homing X and Y. */
  private rise() {
    const m = this.m!, z = Math.max(0, this.pos()[2]), up = Math.min(RISE, m.zmax - 5 - z), known = /z/.test(this.st.toolhead.homed_axes ?? '')
    if (up < 1) return []
    if (known) return [`G1 Z${(z + up).toFixed(2)} F${Z_F}`]
    return m.force ? ['SET_KINEMATIC_POSITION Z=0 SET_HOMED=Z', `G1 Z${up.toFixed(2)} F${Z_F}`] : []
  }
  /** The place at the right edge where the pen hangs off the bed while the probe is still over it. With `why` it returns why that is impossible. */
  private sidePoint(why = false): Pt | string {
    const m = this.m!, s = this.s, x = m.lim[2], y = m.home[1], p = s.padMode === 'station' ? padOnBed(s) : null
    const no = !m.force || !m.eddy || !(m.trip > 0 && m.trip < 5) ? t('This printer does not support homing with the pen in')
      : x + s.dx < EDGE + 10 ? t('With this holder the pen cannot hang off the bed')
      : p && hit(headAt(x, y), p) ? t('The foam is where the head would come down') : ''
    if (why) return no
    if (no) throw new Stop(no)
    return [x, y]
  }
  /** Homing with the pen clamped, part one: raise, home X and Y, then move the head all the way right. */
  homePen() {
    return this.run(t('Home'), async () => {
      await this.check(false)
      const [x, y] = this.sidePoint() as Pt
      this.trust = this.pen = this.atPad = this.aside = false; this.job = null
      await this.publish({ name: t('Home'), dev: this.env.dev, t: this.now })
      await this.send('M104 S0', 'M140 S0', 'G90', 'M220 S100', 'BED_MESH_CLEAR', ...this.rise(), 'G28 X Y', this.g(x, y, 80), 'M400')
      await this.read(); this.aside = true
    })
  }
  /** Part two, only after the user confirms that the pen hangs free: Eddy finds the bed height. */
  homePenDown() {
    return this.run(t('Home'), async () => {
      await this.check(false)
      if (!this.aside) throw new Stop(t('Move the head aside first'))
      const [x, y] = this.sidePoint() as Pt, at = this.pos(), top = this.m!.zmax - 5
      if (Math.abs(at[0] - x) > .1 || Math.abs(at[1] - y) > .1 || !/x.*y.*z/.test(this.st.toolhead.homed_axes ?? '')) { this.aside = false; throw new Stop(t('The head was moved. Start homing again')) }
      this.aside = false
      await this.send('G90', `SET_KINEMATIC_POSITION Z=${top}`, 'PROBE PROBE_SPEED=5 SAMPLES=1', 'M400')
      await this.read()
      const gone = top - this.pos()[2]
      await this.send(`SET_KINEMATIC_POSITION Z=${this.m!.trip}`, `G1 Z${RISE} F${Z_F}`, 'M400')
      if (gone < 10) throw new Stop(t('The sensor triggered too early. Clear everything under the head and try again'))
      await this.send(this.g(...mid(this.m!), 80), `SET_IDLE_TIMEOUT TIMEOUT=${Math.round(this.s.hold * 3600)}`, 'M400')
      await this.read()
      this.trust = true; this.msg = t('Homing done, the pen is still clamped')
    })
  }
  cancelAside() { this.aside = false; this.emit() }
  /** The screen asks for a yes that the pen is up and that there is no paper under the head. */
  home(level: boolean) {
    return this.run(t('Home'), async () => {
      await this.check(false)
      if (this.station()) { const p = padProblem({ ...this.s, paper: null }, this.m!); if (p) throw new Stop(p) }
      const area = level ? meshArea(this.s, this.m!) : null
      this.trust = this.pen = this.atPad = this.aside = false; this.job = null
      await this.publish({ name: t('Home'), dev: this.env.dev, t: this.now })
      await this.send('M104 S0', 'M140 S0', 'G90', 'M220 S100', 'BED_MESH_CLEAR', ...this.rise(), 'G28', 'BED_MESH_CLEAR', 'G1 Z20 F600', 'M400', `SET_IDLE_TIMEOUT TIMEOUT=${Math.round(this.s.hold * 3600)}`)
      if (area) {
        this.msg = t('Measuring the bed'); this.emit()
        await this.send(`BED_MESH_CALIBRATE ${this.m!.eddy ? 'METHOD=rapid_scan ' : ''}PROFILE=plot_studio MESH_MIN=${area[0]},${area[1]} MESH_MAX=${area[2]},${area[3]}`)
        const b = (await this.net().get('/printer/objects/query?bed_mesh')).status.bed_mesh.profiles.plot_studio
        if (!b) throw new Stop(t('Bed measuring failed'))
        const q = b.mesh_params, z = b.points.map((r: any[]) => r.map(Number)) as number[][], f = z.flat(), span = Math.max(...f) - Math.min(...f)
        if (span > 1.2) throw new Stop(t('The bed measurement looks wrong ({0} mm difference). Check that nothing was left on the bed', num(span, 2)))
        this.s = { ...this.s, mesh: { min: [q.min_x, q.min_y], max: [q.max_x, q.max_y], points: z, when: new Date().toLocaleDateString('sv'), span: r2(span) } }
        await this.save()
      }
      await this.send('G90', 'BED_MESH_CLEAR', 'G1 Z50 F600', this.g(...mid(this.m!), 80), 'M400')
      await this.read()
      this.trust = true; this.msg = t('Homing done')
    })
  }
  jog(dx: number, dy: number) { return this.moveTo(() => { const [x, y] = this.pos(); return [x + dx, y + dy] }) }
  /** Pen tip over a point on the bed. */
  goBed(x: number, y: number) { return this.moveTo(() => [x - this.s.dx, y - this.s.dy]) }
  private moveTo(at: () => Pt) {
    return this.run('Moving', async () => {
      await this.check(); this.atPad = false
      const L = this.m!.lim, [x, y] = at()
      await this.send(...this.head(), ...(this.pos()[2] < this.up() - .01 ? [this.zup(10)] : []), this.g(Math.min(Math.max(x, L[0]), L[2]), Math.min(Math.max(y, L[1]), L[3]), this.s.travel), 'M400')
    })
  }
  /** Pen up or down while looking for corners. Never lower than the safe height above the paper. */
  height(d: 1 | -1) {
    return this.run(d > 0 ? 'Raising' : 'Lowering', async () => {
      await this.check(); this.atPad = false
      const z = this.pos()[2], u = this.up(), to = d > 0 ? Math.min(this.m!.zmax - 5, Math.max(z + 10, u + 10)) : z > u + 20 ? u + 10 : Math.max(u, z - 5)
      await this.send(...this.head(), `G1 Z${to.toFixed(2)} F${Z_F}`, 'M400')
    })
  }
  /** Head at touch height over the center, so the pen can be clamped for the first time. */
  toMiddle() {
    return this.run('Lowering', async () => {
      await this.check(); this.pen = this.atPad = false
      await this.send(...this.raise(), this.g(...mid(this.m!), this.s.travel), `G1 Z${(this.up() - this.s.lift).toFixed(2)} F${Z_F}`, 'M400')
    })
  }
  setPad() {
    return this.run('Foam', async () => {
      await this.check()
      const [x, y] = this.pos(), n: Settings = { ...this.s, pad: [x, y], row: 0 }, h = n.padSize / 2, L = this.m!.lim
      if (x - h < L[0] || y - h < L[1] || x + h > L[2] || y + h > L[3]) throw new Stop(t('The foam is too close to the edge for the pen to get around it. Move it a little towards the center'))
      const p = padProblem(n, this.m!)
      if (p) throw new Stop(p)
      this.s = n; this.pen = false; this.msg = t('Foam position saved'); await this.save()
    })
  }
  corner(k: 'a' | 'b') {
    return this.run('Paper corner', async () => {
      await this.check()
      const n: Settings = { ...this.s, [k]: this.pos().slice(0, 2) as Pt }, size = PAPERS.find(p => p.id === n.paperId)!, L = this.m!.lim
      let p: Rect | null = null
      if (size.w) {
        if (!n.a) throw new Stop(t('Show the bottom left corner'))
        const [w, h] = n.land ? [size.h, size.w] : [size.w, size.h]
        p = [n.a[0], n.a[1], r2(n.a[0] + w), r2(n.a[1] + h)]
      } else if (n.a && n.b) {
        p = [Math.min(n.a[0], n.b[0]), Math.min(n.a[1], n.b[1]), Math.max(n.a[0], n.b[0]), Math.max(n.a[1], n.b[1])]
        if (p[2] - p[0] < 50 || p[3] - p[1] < 50) throw new Stop(t('The corners are too close. Show the bottom left and the top right one'))
      }
      if (p) {
        const m = n.margin
        if (p[0] + m < L[0] || p[1] + m < L[1] || p[2] - m > L[2] || p[3] - m > L[3]) throw new Stop(t('The pen cannot reach the whole paper. Move the paper towards the bottom left corner'))
        const w = this.station() ? padProblem({ ...n, paper: p }, this.m!) : ''
        if (w) throw new Stop(w)
      }
      this.s = { ...n, paper: p ?? n.paper, row: this.station() ? n.row : 0 }
      this.msg = p ? t('Paper position saved') : t('Corner saved, now show the other one'); await this.save()
    })
  }
  private row() { const r = this.padRect(), h = (r[3] - r[1]) / ROWS; return { r, h: h * .6, y: r[3] - h * (this.s.row % ROWS + .8) } }
  toPad() {
    return this.run('Pen square', async () => {
      await this.check(); this.pen = false
      const { r, y } = this.row(), x = r[0] + 1.5
      await this.send(...this.raise(), this.g(x, y, this.s.travel), this.zup(), this.g(x, y, 5, this.padTouch()), 'M400'); this.atPad = true
    })
  }
  penSet() { return this.run('Pen', async () => { await this.check(); if (!this.atPad && !this.pen) throw new Stop(t('Move the head to the pen square first')); this.pen = true; this.msg = t('The pen is set') }) }
  /** A frame and a zigzag in the next row: wipes the old blob and gets the ink flowing. */
  private scribble() {
    const { r, y, h } = this.row(), z = this.padTouch() - this.s.press, f = this.s.draw, t = this.s.travel, x0 = r[0] + 1.5, x1 = r[2] - 1.5
    const g = [...this.head(), this.zup()]
    if (this.s.row % ROWS === 0) g.push(this.g(r[0], r[1], t), this.g(r[0], r[1], 10, z), ...([[r[2], r[1]], [r[2], r[3]], [r[0], r[3]], [r[0], r[1]]] as Pt[]).map(p => this.g(p[0], p[1], f, z)), this.zup())
    g.push(this.g(x0, y, t), this.g(x0, y, 10, z))
    for (let i = 1; i <= 10; i++) g.push(this.g(x0 + (x1 - x0) * i / 10, y + (i % 2 ? h : 0), f, z))
    return [...g, this.zup()]
  }
  test() {
    return this.run('Test', async () => {
      await this.check(); this.needPen()
      await this.send(...this.scribble(), 'M400'); this.atPad = false
      this.s = { ...this.s, row: this.s.row + 1 }; await this.save(); this.msg = t('Check the test line in the pen square')
    })
  }
  private needPen() { if (!this.pen) throw new Stop(t('Set the pen on the pen square first')) }
  frame(p: Plan | null) {
    return this.run('Frame', async () => {
      await this.check(); this.atPad = false
      let r = this.s.paper
      if (!r) throw new Stop(t('Show where the paper is first'))
      if (p) { const q = p.lines.flat(); let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of q) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y) } r = [r[0] + a, r[1] + b, r[0] + c, r[1] + d] }
      const [a, b, c, d] = r
      await this.send(...this.raise(), ...([[a, b], [c, b], [c, d], [a, d], [a, b]] as Pt[]).map(q => this.g(q[0], q[1], 60)), 'M400')
    })
  }
  park() { return this.run('Parking', async () => { await this.check(); this.atPad = false; await this.send('BED_MESH_CLEAR', this.parkG()) }) }

  // ---------------------------------------------------------------- drawing
  plan(lines: Line[], lay: Layout, box?: Rect | null): Plan {
    const s = this.s, paper: Rect = s.paper ?? [0, 0, ...paperSize(s)]
    const sq = this.station() ? null : squareRect(s, paper[2] - paper[0], paper[3] - paper[1])
    const start: Pt = sq ? [(sq[0] + sq[2]) / 2, (sq[1] + sq[3]) / 2] : s.pad ? [s.pad[0] - paper[0], s.pad[1] - paper[1]] : [paper[2] - paper[0], 0]
    return makePlan(lines, lay, { paper, margin: s.margin, hole: sq && [sq[0] - SQ_PAD, sq[1] - SQ_PAD, sq[2] + SQ_PAD, sq[3] + SQ_PAD], start, draw: s.draw, travel: s.travel, accel: s.accel, lift: s.lift, box })
  }
  /** The split into small packets depends only on the lines, so the count stays the same when pressure or speed changes. */
  packets(p: Plan) {
    const g: string[] = [], re: string[] = [], ends: number[] = [], [ox, oy] = p.paper, s = this.s, z = this.paperTouch() - s.press
    const down = (a: Pt) => [this.g(ox + a[0], oy + a[1], s.travel), this.g(ox + a[0], oy + a[1], 10, z)]
    let cur: string[] = [], moves = 0, len = 0, pre = ''
    const flush = (done: number) => { if (cur.length) { g.push(cur.join('\n')); re.push(pre); ends.push(done) } cur = []; moves = len = 0; pre = '' }
    p.lines.forEach((l, i) => {
      cur.push(...down(l[0]))
      for (let k = 1; k < l.length; k++) {
        if (moves >= CHUNK || len > SPAN) { flush(i); pre = down(l[k - 1]).join('\n') }
        const a = l[k - 1], b = l[k], m = s.mesh && s.level ? Math.max(1, Math.ceil(dist(a, b) / 20)) : 1
        for (let q = 1; q <= m; q++) cur.push(this.g(ox + a[0] + (b[0] - a[0]) * q / m, oy + a[1] + (b[1] - a[1]) * q / m, s.draw, z))
        moves++; len += dist(a, b)
      }
      cur.push(this.zup()); moves += 2
      if (moves >= CHUNK || len > SPAN) flush(i + 1)
    })
    flush(p.lines.length)
    return { g, re, ends }
  }
  draw(plan: Plan) {
    this.guard()
    if (!this.s.paper || plan.paper.some((v, i) => v !== this.s.paper![i])) throw new Stop(t('Show where the paper is first'))
    return this.go({ plan, i: 0, base: 0 })
  }
  resume() { this.guard(); const j = this.job; if (!j || j.state !== 'paused') throw new Stop(t('There is nothing to resume')); return this.go({ plan: j.plan, i: j.i, base: j.base + j.ms }) }
  private guard() { if (this.busy) throw new Stop(t('Please wait, still running: {0}', t(this.busy))) }
  private go(o: { plan: Plan; i: number; base: number }) {
    return this.run('Plotting', async () => {
      await this.check(); this.needPen(); this.atPad = false; this.want = null; this.pace = 100
      const pk = this.packets(o.plan), run = o.plan.id + '-' + Date.now().toString(36)
      const pre = (this.s.prime ? this.scribble() : [...this.head(), this.zup()]).join('\n')
      if (this.s.prime) { this.s = { ...this.s, row: this.s.row + 1 }; await this.save() }
      this.job = { plan: o.plan, run, i: o.i, ends: pk.ends, state: 'running', ms: 0, base: o.base, start: o.i, solo: !!this.help(), off: false, sent: null }
      this.keep()
      await this.env.runner.start(this.pack(pk, pre))
      await this.follow()
    })
  }
  private pack(pk: { g: string[]; re: string[] }, pre: string, join = false): Job {
    const j = this.job!
    return { id: j.run, base: baseUrl(this.net().host), pre, g: pk.g, re: pk.re, lift: `G90\n${this.zup()}`, park: this.parkG(), start: j.start, solo: j.solo, join }
  }
  private keep() { try { const j = this.job; this.env.store?.set('job', j ? JSON.stringify({ plan: j.plan, run: j.run, base: j.base, start: j.start, solo: j.solo }) : '') } catch { /* a drawing that is too big is not remembered */ } }
  /** Follows the job led by the runner (on the phone a service, also with the screen off). */
  private async follow() {
    const j = this.job!
    let beat = 0
    for (;;) {
      const r = await this.env.runner.status()
      if (!r || r.id !== j.run) throw new Stop(t('The drawing was cancelled'))
      j.i = r.i; j.ms = r.ms; j.off = !!r.off; j.sent = r.sent ?? null
      if (j.solo) this.online = !j.off
      if (r.state !== 'running') { this.finish(r); return }
      if (Date.now() - beat > 3000 && !j.off) {
        beat = Date.now()
        await this.net().get(Q).then(q => { this.st = q.status; this.now = q.eventtime; this.sid = q.eventtime - q.status.toolhead.estimated_print_time; this.online = true; this.neterr = '' }).catch(() => {})
        await this.publish({ name: 'Plotting', dev: this.env.dev, t: this.now, run: j.run, i: j.i, n: j.ends.length }).catch(() => {})
      }
      this.emit()
      await new Promise(f => setTimeout(f, 300))
    }
  }
  private finish(r: RunStatus) {
    const j = this.job; if (!j) return                                     // an emergency stop already cleared it
    this.want = null; this.pace = 100; j.off = false; j.sent = null
    if (r.state === 'stopped') { this.job = null; this.keep(); this.msg = t('The drawing was cancelled'); return }
    j.state = r.state === 'done' ? 'done' : 'paused'
    this.msg = r.state === 'done' ? t('Done! The drawing is finished') : t('Paused. The pen is up')
    if (r.state === 'done') this.keepNone()
    if (r.state === 'error') throw new Stop(t(r.err))
  }
  private keepNone() { this.env.store?.set('job', '') }
  /** The app was reopened while the service is still drawing: keep following it. */
  private async restore() {
    if (this.job || this.busy) return
    const raw = this.env.store?.get('job'); if (!raw) return
    const k = JSON.parse(raw), h = this.help(); let r = await this.env.runner.status()
    if (r?.id !== k.run && k.solo && h?.job === k.run && h!.run) {           // the app was closed, the printer went on without it
      const pk = this.packets(k.plan); this.job = { plan: k.plan, run: k.run, base: k.base, i: k.start, ms: 0, state: 'running', ends: pk.ends, start: k.start, solo: true, off: false, sent: null }
      try { await this.env.runner.start(this.pack(pk, '', true)); r = await this.env.runner.status() } catch (e) { this.job = null; throw e }
    }
    if (!r) { if (k.solo && h) this.keepNone(); return }
    if (k.run !== r.id) { this.job = null; this.keepNone(); return }
    this.job ??= { plan: k.plan, run: k.run, base: k.base, i: r.i, ms: r.ms, state: 'running', ends: this.packets(k.plan).ends, start: k.start ?? 0, solo: !!k.solo, off: false, sent: null }
    if (r.state === 'running') { this.trust = this.pen = true; void this.run('Plotting', () => this.follow()) }
    else try { this.finish(r) } catch (e: any) { this.err = e.message }
  }
  async pause() { await this.ask('pause') }
  async stop() { if (this.busy !== 'Plotting' && !this.other()) { this.job = null; this.keep(); this.msg = ''; this.emit(); return } await this.ask('stop') }
  private async ask(w: 'pause' | 'stop') {
    const o = this.other()
    if (this.busy === 'Plotting') { this.want = w; this.emit(); await this.env.runner.want(w) }
    else if (o?.run && this.help()?.job === o.run) {                          // the printer draws alone, so it can be told directly even if the other device is gone
      await this.send(halt(o.run, w), 'G90', this.zup(), this.parkG()); this.msg = t('Paused. The pen is up'); this.live = null; this.emit()
    } else if (o?.run) { await this.put('req', { job: o.run, want: w }); this.msg = t('Sent to the other device'); this.emit() }
  }
  /** Allowed while drawing: changes the height of the remaining lines. */
  async setPress(v: number) {
    const [a, b] = RANGE.press!, old = this.s
    this.s = { ...this.s, press: r2(Math.min(b, Math.max(a, v))) }
    if (this.job && this.busy === 'Plotting') {
      try { const p = this.packets(this.job.plan); await this.env.runner.update(p.g, p.re, `G90\n${this.zup()}`) } catch (e) { this.s = old; throw e }
    }
    await this.save()
  }
  /** Live pace in percent. Goes back to 100 at the end. */
  async setPace(v: number) { if (this.busy !== 'Plotting') return; this.pace = Math.round(Math.min(200, Math.max(25, v))); this.emit(); await this.send(`M220 S${this.pace}`) }
  async set(d: Partial<Settings>) {
    this.guard()
    const n = { ...this.s, ...d }
    for (const k of Object.keys(d) as (keyof Settings)[]) {
      const r = RANGE[k], v = n[k]
      if (r && !(typeof v === 'number' && v >= r[0] && v <= r[1])) throw new Stop(t('The value must be between {0} and {1}', r[0], r[1]))
    }
    const sp = d.speed && SPEEDS.find(x => x.id === d.speed)
    if (sp) Object.assign(n, { draw: sp.draw, travel: sp.travel, accel: sp.accel, lift: sp.lift })
    else if ('draw' in d || 'travel' in d || 'accel' in d || 'lift' in d) n.speed = 'custom'
    if ('paperId' in d || 'land' in d) Object.assign(n, this.resize(n))
    if (['foam', 'padFoam', 'padMode', 'corner'].some(k => k in d)) { this.pen = this.atPad = false; if (this.trust) await this.publish().catch(() => {}) }
    if ('corner' in d || 'padMode' in d) n.row = 0
    this.s = n
    await this.save()
  }
  private resize(n: Settings): Partial<Settings> {
    const p = PAPERS.find(x => x.id === n.paperId)!
    if (!p.w) return { paper: null, a: null, b: null }
    if (!n.a) return { paper: null }
    const [w, h] = n.land ? [p.h, p.w] : [p.w, p.h], L = this.m?.lim, r: Rect = [n.a[0], n.a[1], r2(n.a[0] + w), r2(n.a[1] + h)]
    if (L && (r[2] - n.margin > L[2] || r[3] - n.margin > L[3]) || (this.m && n.padMode === 'station' && padProblem({ ...n, paper: r }, this.m))) return { paper: null, a: null }
    return { paper: r }
  }
  async freshPad() { this.guard(); this.s = { ...this.s, row: 0 }; await this.save() }
  async estop() {
    this.trust = this.pen = this.aside = false; this.want = 'stop'
    void this.env.runner.want('stop')
    await this.net().post('/printer/emergency_stop', {}, 5000)
    this.job = null; this.keep(); this.err = t('Emergency stop. Lift the pen, then press Restart'); this.emit()
    await this.publish(null, true).catch(() => {})
  }
  async restart() { this.guard(); this.trust = this.pen = this.aside = false; this.err = ''; await this.net().post('/printer/firmware_restart', {}, 30000).catch(() => {}); await this.publish(null, true).catch(() => {}); this.emit() }
  clearErr() { this.err = ''; this.emit() }
}
