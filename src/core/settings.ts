import type { Pt, Rect } from './geo'

export type Corner = 'bl' | 'br' | 'tl' | 'tr'
export type SpeedId = 'fine' | 'normal' | 'fast' | 'turbo' | 'custom'
export type PaperId = 'a5' | 'a4' | 'a3' | 'letter' | 'custom'
export interface MeshData { min: Pt; max: Pt; points: number[][]; when: string; span: number }

/** These values live on the printer, so the phone and the computer share them. */
export interface Settings {
  padMode: 'station' | 'paper'      // foam stuck in the corner of the bed, or a square on the paper itself
  pad: Pt | null; padFoam: number; padSize: number
  corner: Corner; square: number
  foam: number; paper: Rect | null; paperId: PaperId; land: boolean; a: Pt | null; b: Pt | null; margin: number
  speed: SpeedId; draw: number; travel: number; accel: number; lift: number; press: number
  prime: boolean; level: boolean; mesh: MeshData | null; dx: number; dy: number; hold: number; row: number
}
export const DEFAULTS: Settings = {
  padMode: 'station', pad: null, padFoam: 3, padSize: 20, corner: 'br', square: 14,
  foam: 0, paper: null, paperId: 'a4', land: false, a: null, b: null, margin: 10,
  speed: 'normal', draw: 30, travel: 100, accel: 1000, lift: 4, press: .4,
  prime: true, level: true, mesh: null, dx: 35, dy: 0, hold: 8, row: 0,
}
export const RANGE: Partial<Record<keyof Settings, [number, number]>> = {
  padFoam: [0, 6], padSize: [12, 40], square: [10, 30], foam: [0, 10], margin: [0, 40], draw: [5, 120], travel: [20, 250], accel: [200, 2000],
  lift: [2, 10], press: [-1.5, 2.5], dx: [-80, 80], dy: [-80, 80], hold: [1, 24],
}
export const SPEEDS: { id: SpeedId; name: string; hint: string; draw: number; travel: number; accel: number; lift: number }[] = [
  { id: 'fine', name: 'Fine', hint: 'Cleanest lines, for detail', draw: 15, travel: 80, accel: 500, lift: 4 },
  { id: 'normal', name: 'Normal', hint: 'Good for almost everything', draw: 30, travel: 100, accel: 1000, lift: 4 },
  { id: 'fast', name: 'Fast', hint: 'Ballpoint and marker', draw: 60, travel: 150, accel: 1500, lift: 3 },
  { id: 'turbo', name: 'Turbo', hint: 'For test runs, lines may fade', draw: 100, travel: 220, accel: 2000, lift: 3 },
]
export const PAPERS: { id: PaperId; name: string; w: number; h: number }[] = [
  { id: 'a5', name: 'A5', w: 148, h: 210 }, { id: 'a4', name: 'A4', w: 210, h: 297 }, { id: 'letter', name: 'Letter', w: 216, h: 279 }, { id: 'custom', name: 'Custom (2 corners)', w: 0, h: 0 },
]
/** Paper width and height in mm. */
export function paperSize(s: Settings): Pt { const p = PAPERS.find(x => x.id === s.paperId)!; return s.paper ? [s.paper[2] - s.paper[0], s.paper[3] - s.paper[1]] : p.w ? s.land ? [p.h, p.w] : [p.w, p.h] : s.land ? [297, 210] : [210, 297] }
/** Up to 1.1.0 the settings lived under another key and these ids were Serbian. */
const OLD: Record<string, string> = { fino: 'fine', normalno: 'normal', brzo: 'fast', svoje: 'custom', pismo: 'letter', svoj: 'custom', dl: 'bl', dd: 'br', gl: 'tl', gd: 'tr' }
export function readSettings(now: Partial<Settings> | null | '' | undefined, old: Partial<Settings> | null | '' | undefined): Settings | null {
  if (now) return { ...DEFAULTS, ...now }
  if (!old) return null
  const s = { ...DEFAULTS, ...old }, id = <T extends string>(v: T) => (OLD[v] ?? v) as T
  return { ...s, corner: id(s.corner), speed: id(s.speed), paperId: id(s.paperId) }
}
