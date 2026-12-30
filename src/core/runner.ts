import { Stop } from './geo'
import type { Net } from './net'
import { SQ, count, halt, helper, put } from './solo'

/** The whole job prepared in advance as small packets, so the Android service can run it with the screen off. */
export interface Job {
  id: string; base: string
  pre: string; g: string[]; re: string[]          // re = return to the place if the pen was raised in the middle of a line
  lift: string; park: string
  start: number
  solo?: boolean; join?: boolean                  // solo = the printer draws alone (see solo.ts), join = it already is, only follow it
}
export type RunState = 'running' | 'paused' | 'stopped' | 'done' | 'error'
export interface RunStatus { id: string; state: RunState; i: number; err: string; ms: number; off?: boolean; sent?: number | null }   // off = no network right now, sent = percent of the drawing already on the printer
export interface Runner {
  start(job: Job): Promise<void>
  want(w: 'pause' | 'stop'): Promise<void>
  update(g: string[], re: string[], lift: string): Promise<void>
  status(): Promise<RunStatus | null>
}

export const Q = '/printer/objects/query?webhooks&stepper_enable&print_stats&gcode_move&toolhead&' + SQ
export const REQ = '/server/database/item?namespace=plot_studio&key=req'

/** Why drawing must not go on, or empty. */
export function blocked(st: any): string {
  if (st.webhooks.state !== 'ready') return 'The printer stopped'
  if (['printing', 'paused'].includes(st.print_stats.state)) return 'A normal print is running'
  const e = st.stepper_enable.steppers
  if (!(e.stepper_x && e.stepper_y && e.stepper_z)) return 'The motors turned off. Home again'
  if (st.gcode_move.homing_origin.slice(0, 3).some((v: number) => Math.abs(v) > .001)) return 'A Z offset is set in Fluidd. Set it back to 0'
  return ''
}

/** Runs the job from the app itself (computer). Android has the same thing in Java: JobRunner.java. */
export class JsRunner implements Runner {
  private st: RunStatus | null = null
  private w: 'pause' | 'stop' | null = null
  private job: Job | null = null
  private fresh = false
  constructor(private net: () => Net, private awake: (on: boolean) => void = () => {}, private tick = 1000) {}
  async start(job: Job) {
    if (this.st?.state === 'running') throw new Stop('A drawing is already running')
    this.job = { ...job }; this.w = null; this.fresh = false
    this.st = { id: job.id, state: 'running', i: job.start, err: '', ms: 0 }
    void this.loop(this.job, this.st)
  }
  async want(w: 'pause' | 'stop') { if (this.st?.state === 'running') this.w = w }
  async update(g: string[], re: string[], lift: string) { if (this.job && g.length === this.job.g.length) { Object.assign(this.job, { g, re, lift }); this.fresh = true } }
  async status() { return this.st && { ...this.st } }
  private async loop(j: Job, st: RunStatus) {
    const net = this.net(), t0 = Date.now()
    const send = (g: string, ms = 400000) => net.post('/printer/gcode/script', { script: g }, ms)
    this.awake(true)
    try {
      if (j.solo) return await this.solo(j, st)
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
      // if the network dropped, keep trying to raise the pen from the paper
      for (let n = 0; n < 60; n++) try { await send((j.solo ? halt(j.id, 'pause') + '\n' : '') + j.lift, 10000); break } catch (x: any) { if (x?.status) break; await new Promise(f => setTimeout(f, 1500)) }
      st.ms = Date.now() - t0; st.off = false; st.err = e instanceof Error ? e.message : String(e); st.state = 'error'
    } finally { this.awake(false) }
  }
  /** Hands the whole drawing to the printer and then only watches. A lost network is waited out, the printer does not notice it. */
  private async solo(j: Job, st: RunStatus) {
    const net = this.net(), sleep = (ms: number) => new Promise(f => setTimeout(f, ms)), n = count(j)
    const send = (g: string, ms = 60000) => net.post('/printer/gcode/script', { script: g }, ms)
    /** Repeats while there is no network. An answer from Klipper itself is final. */
    const again = async <T>(f: () => Promise<T>, any = false) => { for (;;) try { const r = await f(); st.off = false; return r } catch (e: any) { if (!any && e?.status && e.status < 500) throw e; st.off = true; await sleep(this.tick) } }
    const upload = async (k: number) => {
      while (k < n && !this.w) {
        const part: string[] = []; let size = 0
        while (k < n && size < 40000) { const p = put(j, k++); part.push(p); size += p.length }
        await again(() => send(part.join('\n')))
        if (st.sent != null) st.sent = Math.round(100 * k / n)
      }
    }
    if (!j.join) {
      st.sent = 0
      await again(() => send(`_PLOT_STUDIO JOB=${j.id}`)); await upload(0)
      if (!this.w) await again(() => send(`_PLOT_STUDIO START=${n} ID=${j.id}`))
      st.sent = null
    }
    this.awake(false)
    for (let still = 0, at = -1; ;) {
      const s = (await again(() => net.get(Q, 5000), true)).status, h = helper(s)
      if (s.webhooks.state !== 'ready') throw new Stop('The printer stopped')
      if (h?.job !== j.id) throw new Stop('The printer no longer has this drawing')
      st.i = Math.min(j.g.length, j.start + Math.max(0, h.i - 1)); st.ms = Math.max(0, (h.b - h.a) * 1000)
      if (h.run > 1) { st.state = h.run === 2 ? 'done' : h.run === 4 ? 'stopped' : 'paused'; return }
      if (this.w) { const w = this.w; await again(() => send([halt(j.id, w), j.lift, j.park].join('\n'), 300000)); continue }
      const b = blocked(s); if (b) throw new Stop(b)
      if (this.fresh) { this.fresh = false; await upload(h.i); continue }
      still = h.i === at && s.toolhead.print_time <= s.toolhead.estimated_print_time ? still + 1 : 0; at = h.i
      if (still > 5) throw new Stop('The printer stopped in the middle of the drawing')
      await sleep(this.tick)
    }
  }
}
