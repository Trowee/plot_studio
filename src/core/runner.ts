import { Stop } from './geo'
import type { Net } from './net'

/** The whole job prepared in advance as small packets, so the Android service can run it with the screen off. */
export interface Job {
  id: string; base: string
  pre: string; g: string[]; re: string[]          // re = return to the place if the pen was raised in the middle of a line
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
  constructor(private net: () => Net, private awake: (on: boolean) => void = () => {}) {}
  async start(job: Job) {
    if (this.st?.state === 'running') throw new Stop('A drawing is already running')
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
      // if the network dropped, keep trying to raise the pen from the paper
      for (let n = 0; n < 60; n++) try { await send(j.lift, 10000); break } catch (x: any) { if (x?.status) break; await new Promise(f => setTimeout(f, 1500)) }
      st.ms = Date.now() - t0; st.err = e instanceof Error ? e.message : String(e); st.state = 'error'
    } finally { this.awake(false) }
  }
}
