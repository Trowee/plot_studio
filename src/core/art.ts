import { clipLine, type Line, type Pt } from './geo'
import * as A from './classic'
import * as B from './more'
import { miks } from './miks'
import { blur, darkness, type ArtOpts, type Gray } from './raster'
export { PRESET, type ArtOpts, type Frame, type Gray } from './raster'

export type StyleId = 'miks' | 'portret' | 'skica' | 'srafura' | 'potezi' | 'ckrabotine' | 'strip' | 'gravura' | 'talasi' | 'spirala' | 'petlje' | 'prstenovi' | 'zraci' | 'reljef' | 'tok' | 'linija' | 'lavirint' | 'konture'
  | 'tackice' | 'kruzici' | 'pikseli' | 'goblen' | 'trouglovi' | 'mozaik' | 'slova' | 'crtez' | 'obris' | 'prazno'
export type GroupId = 'ruka' | 'linije' | 'oblici' | 'nacrtano'
export const GROUPS: { id: GroupId; name: string }[] = [{ id: 'ruka', name: 'Kao rukom' }, { id: 'linije', name: 'Od linija' }, { id: 'oblici', name: 'Od oblika' }, { id: 'nacrtano', name: 'Nacrtano' }]
/** Klizači koje stil zaista koristi, sa imenom koje u njemu imaju smisla. */
export type Ctl = 'detail' | 'dark' | 'clean' | 'size' | 'angle' | 'seed' | 'word'
export interface Style { id: StyleId; name: string; hint: string; photo: boolean; group: GroupId; ctl: Partial<Record<Ctl, string>> }
const D = 'Detalji', S = 'Senke', C = 'Izbaci sitne crtice', R = 'Razmak linija', U = 'Ugao', V = 'Drugačiji raspored'
export const STYLES: Style[] = [
  { id: 'miks', name: 'Najlepši miks', hint: 'Čiste konture, brada i obrve dlaka po dlaka, senka samo gde treba. Sam iseče lik', photo: true, group: 'ruka', ctl: { detail: D, dark: S, size: R, angle: 'Ugao senke', clean: C, seed: V } },
  { id: 'portret', name: 'Portret', hint: 'Meke senke, a kosa i brada dlaka po dlaka. Najbolje za lice izbliza', photo: true, group: 'ruka', ctl: { detail: D, dark: S, size: R, angle: 'Ugao senke', clean: C, seed: V } },
  { id: 'skica', name: 'Skica', hint: 'Brza skica, za ljude i životinje', photo: true, group: 'ruka', ctl: { detail: D, dark: S, size: R, angle: 'Ugao senke', clean: C } },
  { id: 'srafura', name: 'Šrafura', hint: 'Senke od ukrštenih linija', photo: true, group: 'ruka', ctl: { detail: 'Gustina', dark: S, angle: U, clean: C } },
  { id: 'potezi', name: 'Potezi', hint: 'Kratki potezi koji prate oblik, kao krzno', photo: true, group: 'ruka', ctl: { detail: 'Gustina', dark: S, size: 'Dužina poteza', angle: 'Zakreni poteze', seed: V } },
  { id: 'ckrabotine', name: 'Čkrabotine', hint: 'Šara dok ne potamni', photo: true, group: 'ruka', ctl: { detail: 'Gustina', dark: S, size: 'Zamah', angle: 'Pravac', seed: V } },
  { id: 'strip', name: 'Strip', hint: 'Konture, tačkice i pune crne površine', photo: true, group: 'ruka', ctl: { detail: D, dark: S, size: 'Veličina tačkica', angle: U, clean: C } },
  { id: 'gravura', name: 'Gravura', hint: 'Kao na novčanici', photo: true, group: 'linije', ctl: { detail: 'Gustina', dark: S, size: 'Krivljenje', angle: U } },
  { id: 'talasi', name: 'Talasi', hint: 'Fotografija od talasastih linija', photo: true, group: 'linije', ctl: { detail: 'Gustina', dark: S, size: 'Visina talasa', angle: U } },
  { id: 'reljef', name: 'Reljef', hint: 'Linije se izdižu kao brda', photo: true, group: 'linije', ctl: { detail: 'Gustina', dark: S, size: 'Visina' } },
  { id: 'spirala', name: 'Spirala', hint: 'Jedna spirala od sredine', photo: true, group: 'linije', ctl: { detail: 'Gustina', dark: S, size: 'Visina talasa' } },
  { id: 'prstenovi', name: 'Prstenovi', hint: 'Krugovi oko sredine, kao godovi', photo: true, group: 'linije', ctl: { detail: 'Gustina', dark: S } },
  { id: 'zraci', name: 'Zraci', hint: 'Sve linije idu iz sredine', photo: true, group: 'linije', ctl: { detail: 'Gustina', dark: S, angle: U } },
  { id: 'petlje', name: 'Petlje', hint: 'Vijugava linija puna petlji', photo: true, group: 'linije', ctl: { detail: 'Gustina', dark: S, size: 'Veličina petlji' } },
  { id: 'tok', name: 'Vetar', hint: 'Linije teku kao vetar preko slike', photo: true, group: 'linije', ctl: { detail: 'Gustina', dark: S, size: 'Širina talasa', angle: 'Pravac', seed: 'Drugačiji vetar' } },
  { id: 'linija', name: 'Jedna linija', hint: 'Ceo crtež bez podizanja olovke', photo: true, group: 'linije', ctl: { detail: D, dark: S, seed: V } },
  { id: 'lavirint', name: 'Lavirint', hint: 'Jedna izlomljena linija, gušća u tamnom', photo: true, group: 'linije', ctl: { detail: 'Gustina', dark: S, seed: V } },
  { id: 'konture', name: 'Konture', hint: 'Slojevi kao na mapi', photo: true, group: 'linije', ctl: { detail: 'Broj slojeva', dark: S, clean: C } },
  { id: 'tackice', name: 'Tačkice', hint: 'Samo tačke. Lepo, ali se dugo crta', photo: true, group: 'oblici', ctl: { detail: 'Broj tačkica', dark: S, size: 'Veličina tačkica', seed: V } },
  { id: 'kruzici', name: 'Kružići', hint: 'Kao slika u starim novinama', photo: true, group: 'oblici', ctl: { detail: 'Broj kružića', dark: S, size: 'Popunjenost', angle: U } },
  { id: 'pikseli', name: 'Pikseli', hint: 'Kvadrati u kvadratima', photo: true, group: 'oblici', ctl: { detail: 'Broj kvadrata', dark: S, size: 'Popunjenost', angle: U } },
  { id: 'goblen', name: 'Goblen', hint: 'Bod po bod, kao vez', photo: true, group: 'oblici', ctl: { detail: 'Broj bodova', dark: S, size: 'Veličina boda', angle: U } },
  { id: 'trouglovi', name: 'Trouglovi', hint: 'Slika od šrafiranih trouglova', photo: true, group: 'oblici', ctl: { detail: 'Broj trouglova', dark: S, size: R, angle: U, seed: V } },
  { id: 'mozaik', name: 'Mozaik', hint: 'Polja kao napuklo staklo', photo: true, group: 'oblici', ctl: { detail: 'Broj polja', dark: S, size: 'Pravilnost', seed: V } },
  { id: 'slova', name: 'Od slova', hint: 'Slika ispisana tvojim tekstom', photo: true, group: 'oblici', ctl: { detail: 'Broj redova', dark: S, size: 'Veličina slova', word: 'Tekst' } },
  { id: 'crtez', name: 'Crtež', hint: 'Za već nacrtano: skica, potpis, lineart', photo: false, group: 'nacrtano', ctl: { detail: D, clean: C } },
  { id: 'obris', name: 'Obris', hint: 'Ivice logoa i punih oblika', photo: false, group: 'nacrtano', ctl: { detail: D, dark: 'Popuni linijama', size: R, angle: U, clean: C } },
  { id: 'prazno', name: 'Bez linija', hint: 'Slika služi samo kao podloga, a crtaš ti', photo: false, group: 'nacrtano', ctl: {} },
]
const MAKE: Record<StyleId, (im: Gray, o: ArtOpts) => Line[]> = {
  miks,  skica: A.skica, srafura: A.srafura, talasi: A.talasi, spirala: A.spirala, linija: A.linija, konture: A.konture, crtez: A.crtez, obris: A.obris, portret: B.portret, potezi: B.potezi, ckrabotine: B.ckrabotine, strip: B.strip, gravura: B.gravura, reljef: B.reljef, prstenovi: B.prstenovi,
  zraci: B.zraci, petlje: B.petlje, tok: B.tok, lavirint: B.lavirint, tackice: B.tackice, kruzici: B.kruzici, pikseli: B.pikseli, goblen: B.goblen, trouglovi: B.trouglovi, mozaik: B.mozaik, slova: B.slova, prazno: B.prazno,
}

/** Svetlina, kontrast i ublažavanje šuma, pre bilo kog stila. */
function prepare(im: Gray, o: ArtOpts): Gray {
  if (o.light === 50 && o.contrast === 50 && !o.soft) return im
  const { w, h } = im, n = w * h, d = new Float32Array(n), s = Float32Array.from({ length: Math.ceil(n / 5) }, (_, i) => im.d[i * 5]).sort(), lo = s[Math.floor(s.length * .01)], k = 1 / Math.max(20, s[Math.floor(s.length * .985)] - lo)
  const g = 2 ** ((50 - o.light) / 28), c = 2 ** ((o.contrast - 50) / 25)
  for (let i = 0; i < n; i++) { const v = Math.min(1, Math.max(0, (im.d[i] - lo) * k)) ** g; d[i] = 255 * (v < .5 ? .5 * (2 * v) ** c : 1 - .5 * (2 - 2 * v) ** c) }
  return { ...im, d: blur(d, w, h, o.soft / 100 * 9 * Math.max(w, h) / 900) }
}
/** Blago drhtanje cele slike, pa linije deluju kao povučene rukom. */
function shake(L: Line[], a: number, u: number): Line[] {
  if (a <= 0) return L
  const k = a / 100 * 5 * u, f = .055 / u, step = 9 * u
  return L.map((l, n) => {
    const p: Line = [l[0]]; for (let i = 1; i < l.length; i++) { const A = l[i - 1], B = l[i], m = Math.min(400, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / step)); for (let j = 1; j <= m; j++) p.push([A[0] + (B[0] - A[0]) * j / m, A[1] + (B[1] - A[1]) * j / m]) }
    return p.map(([x, y]) => [x + k * (Math.sin(y * f + n * .9) * .6 + Math.sin(x * f * 1.9 + n) * .4), y + k * (Math.sin(x * f * 1.1 + n * 1.3) * .6 + Math.sin(y * f * 2.1 + n * .7) * .4)] as Pt)
  })
}
function framed(L: Line[], o: ArtOpts, w: number, h: number): Line[] {
  if (o.frame === 'bez') return L
  const rect = (m: number): Line => [[m, m], [w - m, m], [w - m, h - m], [m, h - m], [m, m]], u = Math.max(w, h) / 900
  if (o.frame !== 'krug') return [...L.flatMap(l => clipLine(l, [0, 0, w, h], null)), rect(0), ...(o.frame === 'dupla' ? [rect(-9 * u)] : [])]
  const rx = w / 2, ry = h / 2, ov = (k: number): Line => Array.from({ length: 181 }, (_, i) => [rx + k * rx * Math.cos(i * Math.PI / 90), ry + k * ry * Math.sin(i * Math.PI / 90)] as Pt), out: Line[] = [ov(1)]
  const v = (p: Pt) => ((p[0] - rx) / rx) ** 2 + ((p[1] - ry) / ry) ** 2
  for (const l of L) {                                                                                             // iseci na elipsu; prelaz se traži polovljenjem
    let run: Line = v(l[0]) < 1 ? [l[0]] : []
    for (let i = 1; i < l.length; i++) { const a = v(l[i - 1]) < 1, b = v(l[i]) < 1; if (a !== b) { let p = a ? l[i - 1] : l[i], q = a ? l[i] : l[i - 1]; for (let k = 0; k < 12; k++) { const m: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; if (v(m) < 1) p = m; else q = m } run.push(p); if (a) { if (run.length > 1) out.push(run); run = [] } } if (b) run.push(l[i]) }
    if (run.length > 1) out.push(run)
  }
  return out
}
export function makeArt(id: StyleId, src: Gray, o: ArtOpts): Line[] {
  const im = prepare(src, o), u = Math.max(im.w, im.h) / 900, L = MAKE[id](im, o)
  if (o.edge > 0 && id !== 'prazno') L.push(...A.sketchLines(im, { ...o, detail: 20 + o.edge * .55, clean: Math.max(o.clean, 40) }, darkness(im, { ...o, dark: 50 }, .7)))
  return framed(shake(L, o.wob, u), o, im.w, im.h).map(l => l.map(p => [Math.round(p[0] * 20) / 20, Math.round(p[1] * 20) / 20] as Pt))
}

/** Fotografija ima mnogo srednjih tonova; crtež i logo nemaju. */
export function guessPhoto(im: Gray) {
  let mid = 0, n = 0; const s = blur(im.d, im.w, im.h, 2)
  for (let i = 0; i < s.length; i += 5) { n++; if (s[i] > 60 && s[i] < 205) mid++ }
  return mid / n > .3
}
