import type { Pt, Rect } from './geo'

export type Corner = 'dl' | 'dd' | 'gl' | 'gd'
export type SpeedId = 'fino' | 'normalno' | 'brzo' | 'turbo' | 'svoje'
export type PaperId = 'a5' | 'a4' | 'a3' | 'pismo' | 'svoj'
export interface MeshData { min: Pt; max: Pt; points: number[][]; when: string; span: number }

/** Ove vrednosti stoje na štampaču, pa ih telefon i računar dele. */
export interface Settings {
  padMode: 'station' | 'paper'      // pena zalepljena u uglu stola, ili kvadratić na samom papiru
  pad: Pt | null; padFoam: number; padSize: number
  corner: Corner; square: number
  foam: number; paper: Rect | null; paperId: PaperId; land: boolean; a: Pt | null; b: Pt | null; margin: number
  speed: SpeedId; draw: number; travel: number; accel: number; lift: number; press: number
  prime: boolean; level: boolean; mesh: MeshData | null; dx: number; dy: number; hold: number; row: number
}
export const DEFAULTS: Settings = {
  padMode: 'station', pad: null, padFoam: 3, padSize: 20, corner: 'dd', square: 14,
  foam: 0, paper: null, paperId: 'a4', land: false, a: null, b: null, margin: 10,
  speed: 'normalno', draw: 30, travel: 100, accel: 1000, lift: 4, press: .4,
  prime: true, level: true, mesh: null, dx: 35, dy: 0, hold: 8, row: 0,
}
export const RANGE: Partial<Record<keyof Settings, [number, number]>> = {
  padFoam: [0, 6], padSize: [12, 40], square: [10, 30], foam: [0, 10], margin: [0, 40], draw: [5, 120], travel: [20, 250], accel: [200, 2000],
  lift: [2, 10], press: [-1.5, 2.5], dx: [-80, 80], dy: [-80, 80], hold: [1, 24],
}
export const SPEEDS: { id: SpeedId; name: string; hint: string; draw: number; travel: number; accel: number; lift: number }[] = [
  { id: 'fino', name: 'Fino', hint: 'Najlepše linije, za detalje', draw: 15, travel: 80, accel: 500, lift: 4 },
  { id: 'normalno', name: 'Normalno', hint: 'Dobro za skoro sve', draw: 30, travel: 100, accel: 1000, lift: 4 },
  { id: 'brzo', name: 'Brzo', hint: 'Hemijska i marker', draw: 60, travel: 150, accel: 1500, lift: 3 },
  { id: 'turbo', name: 'Turbo', hint: 'Za probu, linije mogu da poblede', draw: 100, travel: 220, accel: 2000, lift: 3 },
]
export const PAPERS: { id: PaperId; name: string; w: number; h: number }[] = [
  { id: 'a5', name: 'A5', w: 148, h: 210 }, { id: 'a4', name: 'A4', w: 210, h: 297 }, { id: 'pismo', name: 'Letter', w: 216, h: 279 }, { id: 'svoj', name: 'Drugi (2 ugla)', w: 0, h: 0 },
]
/** Širina i visina papira u mm. */
export function paperSize(s: Settings): Pt { const p = PAPERS.find(x => x.id === s.paperId)!; return s.paper ? [s.paper[2] - s.paper[0], s.paper[3] - s.paper[1]] : p.w ? s.land ? [p.h, p.w] : [p.w, p.h] : s.land ? [297, 210] : [210, 297] }
