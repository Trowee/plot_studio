import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import { createInterface } from 'node:readline'
import type { Job, Runner, RunStatus } from '../src/core/runner'

const root = join(import.meta.dirname, '..', 'android/app/build/intermediates/javac'), pkg = 'com/nnstdios/plotstudio'
const main = join(root, 'debug/compileDebugJavaWithJavac/classes'), test = join(root, 'debugUnitTest/compileDebugUnitTestJavaWithJavac/classes')
const lib = join(process.env.GRADLE_USER_HOME ?? join(homedir(), '.gradle'), 'caches/modules-2/files-2.1/org.json/json/20250517')
const jar = existsSync(lib) ? readdirSync(lib).map(d => join(lib, d, 'json-20250517.jar')).find(existsSync) : undefined
const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin/java') : 'java'
/** Exists only after `gradlew compileDebugUnitTestJavaWithJavac`. */
export const built = !!jar && existsSync(join(main, pkg, 'JobRunner.class')) && existsSync(join(test, pkg, 'RunnerMain.class'))

export class JavaRunner implements Runner {
  private st: RunStatus | null = null
  private ps: ChildProcess | null = null
  constructor(private gap = 2000) {}
  async start(job: Job) {
    const st: RunStatus = this.st = { id: job.id, state: 'running', i: job.start, err: '', ms: 0 }; let bad = ''
    const ps = this.ps = spawn(java, ['-cp', [main, test, jar!].join(delimiter), 'com.nnstdios.plotstudio.RunnerMain', String(this.gap)])
    ps.stderr!.on('data', d => { bad += d }); createInterface({ input: ps.stdout! }).on('line', l => Object.assign(st, JSON.parse(l)))
    ps.on('close', () => { if (st.state === 'running') Object.assign(st, { state: 'error', err: 'java: ' + bad }) })
    this.say(job)
  }
  private say(o: object) { if (this.ps?.exitCode === null) this.ps.stdin!.write(JSON.stringify(o) + '\n') }
  async want(want: 'pause' | 'stop') { this.say({ want }) }
  async update(g: string[], re: string[], lift: string) { this.say({ g, re, lift }) }
  async status() { return this.st && { ...this.st } }
}
