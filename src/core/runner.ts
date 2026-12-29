import { Stop } from './geo'
import type { Net } from './net'

/** Ceo posao unapred spremljen kao mali paketi, da ga može voditi i Android servis dok je ekran ugašen. */
export interface Job {
  id: string; base: string
  pre: string; g: string[]; re: string[]          // re = povratak na mesto ako je olovka usred linije podignuta
  lift: string; park: string
  start: number
}
export type RunState = 'running' | 'paused' | 'stopped' | 'done' | 'error'
export interface RunStatus { id: string; state: RunState; i: number; err: string; ms: number }
export interface Runner {
  start(job: Job): Promise<void>
  want(w: 'pause' | 'stop'): Promise<void>
  update(g: string[], re: string[], lift: string): Promise<void>
  status(): Promise<RunStatus | null>
}

export const Q = '/printer/objects/query?webhooks&stepper_enable&print_stats&gcode_move&toolhead'
export const REQ = '/server/database/item?namespace=plot_studio&key=req'

/** Zašto crtanje ne sme dalje, ili prazno. */
export function blocked(st: any): string {
  if (st.webhooks.state !== 'ready') return 'Štampač se zaustavio'
  if (['printing', 'paused'].includes(st.print_stats.state)) return 'Obična štampa je u toku'
  const e = st.stepper_enable.steppers
  if (!(e.stepper_x && e.stepper_y && e.stepper_z)) return 'Motori su se ugasili. Treba novi Home'
  if (st.gcode_move.homing_origin.slice(0, 3).some((v: number) => Math.abs(v) > .001)) return 'U Fluidd-u je uključen offset. Vrati ga na 0'
  return ''
}

/** Vodi posao iz same aplikacije (računar). Android ima isto ovo u Javi: JobRunner.java. */
export class JsRunner implements Runner {
  private st: RunStatus | null = null
  private w: 'pause' | 'stop' | null = null
  private job: Job | null = null
  constructor(private net: () => Net, private awake: (on: boolean) => void = () => {}) {}
  async start(job: Job) {
    if (this.st?.state === 'running') throw new Stop('Crtanje je već u toku')
    this.job = { ...job }; this.w = null
    this.st = { id: job.id, state: 'running', i: job.start, err: '', ms: 0 }
    void this.loop(this.job, this.st)
  }
  async want(w: 'pause' | 'stop') { if (this.st?.state === 'running') this.w = w }
  async update(g: string[], re: string[], lift: string) { if (this.job && g.length === this.job.g.length) Object.assign(this.job, { g, re, lift }) }
  async status() { return this.st && { ...this.st } }
  private async loop(j: Job, st: RunStatus) {
    const net = this.net(), t0 = Date.now()
    const send = (g: string, ms = 400000) => net.post('/printer/gcode/script', { script: g }, ms)
    this.awake(true)
    try {
      let up = true, chk = 0
      await send(j.pre)
      while (st.i < j.g.length) {
        if (Date.now() - chk > 2000) {
          const b = blocked((await net.get(Q)).status)
          if (b) throw new Stop(b)
          const q = await net.get(REQ).catch(() => null)
          if (q?.value?.job === j.id && ['pause', 'stop'].includes(q.value.want)) this.w = q.value.want
          chk = Date.now()
        }
        if (this.w) break
        await send((up && j.re[st.i] ? j.re[st.i] + '\n' : '') + j.g[st.i])
        up = false; st.i++; st.ms = Date.now() - t0
      }
      await send(j.lift); await send(j.park, 300000)
      st.ms = Date.now() - t0
      st.state = st.i >= j.g.length ? 'done' : this.w === 'stop' ? 'stopped' : 'paused'
    } catch (e) {
      // ako je pukla mreža, uporno pokušavaj da podigneš olovku sa papira
      for (let n = 0; n < 60; n++) try { await send(j.lift, 10000); break } catch (x: any) { if (x?.status) break; await new Promise(f => setTimeout(f, 1500)) }
      st.ms = Date.now() - t0; st.err = e instanceof Error ? e.message : String(e); st.state = 'error'
    } finally { this.awake(false) }
  }
}
