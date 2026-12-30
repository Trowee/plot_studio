import { t } from './core/i18n'
import type { FaceMesh } from '@mediapipe/face_mesh'
import type { SelfieSegmentation } from '@mediapipe/selfie_segmentation'
import type { Pt } from './core/geo'
import { box } from './core/raster'

/**
 * Finds the person in the image and removes the background. The model (Google MediaPipe) is part of the app and runs on the device,
 * so the image never leaves it and no internet is needed.
 */
export interface Cut { bmp: ImageBitmap; box: [number, number, number, number]; face?: Pt[] }       // box is 0..1, the part of the image where the person is
let ai: Promise<(im: CanvasImageSource & { width: number; height: number }) => Promise<Float32Array>> | null = null
const N = 512, dir = () => new URL('person/', document.baseURI).href
const script = (f: string) => new Promise<void>((ok, no) => { const s = document.createElement('script'); s.src = dir() + f; s.onload = () => ok(); s.onerror = () => no(Error(t('Model is missing'))); document.head.append(s) })
type Pic = HTMLCanvasElement
let mesh: Promise<(im: Pic) => Promise<Pt[] | null>> | null = null
/** 478 face points, 0..1 on the given image, or null when there is no face. */
function loadFace() {
  return mesh ??= (async () => {
    await script('face_mesh.js')
    const C = (globalThis as unknown as { FaceMesh: typeof FaceMesh }).FaceMesh, x = new C({ locateFile: f => dir() + f }); let got: Pt[] | null = null
    x.setOptions({ maxNumFaces: 1, refineLandmarks: true, minDetectionConfidence: .4, minTrackingConfidence: .4 })
    x.onResults(r => { const l = r.multiFaceLandmarks?.[0]; got = l ? l.map(p => [p.x, p.y] as Pt) : null })
    await x.initialize()
    return async (im: Pic) => { got = null; x.reset(); await x.send({ image: im }); return got }
  })().catch(e => { mesh = null; throw e })
}

function load() {
  return ai ??= (async () => {
    await script('selfie_segmentation.js')
    const C = (globalThis as unknown as { SelfieSegmentation: typeof SelfieSegmentation }).SelfieSegmentation, x = new C({ locateFile: f => dir() + f })
    x.setOptions({ modelSelection: 0, selfieMode: false })
    let got: ((v: CanvasImageSource) => void) | null = null
    x.onResults(r => got?.(r.segmentationMask))
    await x.initialize()
    const cv = document.createElement('canvas'), out = document.createElement('canvas'); cv.width = cv.height = out.width = out.height = N
    return async (im: CanvasImageSource & { width: number; height: number }) => {                                                                  // mask N x N, 0..1
      const c = cv.getContext('2d')!; c.fillStyle = '#fff'; c.fillRect(0, 0, N, N)
      const k = N / Math.max(im.width, im.height), w = im.width * k, h = im.height * k; c.drawImage(im, (N - w) / 2, (N - h) / 2, w, h)
      const o = out.getContext('2d', { willReadFrequently: true })!; let done = false
      got = m => { o.clearRect(0, 0, N, N); o.drawImage(m, 0, 0, N, N); done = true }
      x.reset(); await x.send({ image: cv }); got = null
      if (!done) throw Error(t('Model did not respond'))
      const d = o.getImageData(0, 0, N, N).data
      return Float32Array.from({ length: N * N }, (_, i) => d[i * 4 + 3] / 255)
    }
  })().catch(e => { ai = null; throw e })
}

type Box = [number, number, number, number]
/** The largest connected area, so random spots in the background do not count. Returns the mask and its box. */
export function biggest(m: Float32Array, w: number, h: number): { m: Float32Array; box: Box; n: number } {
  const seen = new Uint8Array(w * h), keep: number[][] = []
  for (let s = 0; s < m.length; s++) {
    if (seen[s] || m[s] < .5) continue
    const q = [s]; seen[s] = 1
    for (let i = 0; i < q.length; i++) { const p = q[i], x = p % w; for (const n of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (n >= 0 && n < m.length && !seen[n] && m[n] >= .5) { seen[n] = 1; q.push(n) } }
    keep.push(q)
  }
  keep.sort((a, b) => b.length - a.length)
  const on = new Float32Array(w * h), b: Box = [w, h, 0, 0]
  for (const q of keep) { if (q.length < keep[0].length * .25) break; for (const p of q) { const x = p % w, y = (p / w) | 0; on[p] = 1; b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x + 1); b[3] = Math.max(b[3], y + 1) } }
  const r = Math.ceil(w / 60), near = box(on, w, h, r)                                    // soft edges (hair) around the area stay
  return { m: m.map((v, i) => near[i] > 0 ? v : 0), box: b, n: keep[0]?.length ?? 0 }
}
/** Guides the rough mask along the edges of the image (guided filter), so it follows hair and shoulders. */
export function guide(I: Float32Array, m: Float32Array, w: number, h: number, r: number, eps = .0015) {
  const f = (g: Float32Array) => box(g, w, h, r), mul = (a: Float32Array, b: Float32Array) => a.map((v, i) => v * b[i])
  const mi = f(I), mm = f(m), im = f(mul(I, m)), ii = f(mul(I, I)), a = im.map((v, i) => (v - mi[i] * mm[i]) / (ii[i] - mi[i] * mi[i] + eps)), b = mm.map((v, i) => v - a[i] * mi[i]), A = f(a), B = f(b)
  return I.map((v, i) => Math.min(1, Math.max(0, A[i] * v + B[i])))
}

export async function cutPerson(bmp: ImageBitmap): Promise<Cut> {
  const run = await load().catch(() => { throw Error(t('Background removal does not work on this device')) })
  const crop = async (x: number, y: number, w: number, h: number) => createImageBitmap(bmp, x, y, w, h)
  // the first pass finds where the person is, the second looks only at them, so the edges are much finer
  const W = bmp.width, H = bmp.height, k = N / Math.max(W, H), ox = (N - W * k) / 2, oy = (N - H * k) / 2, a = biggest(await run(bmp), N, N)
  if (a.n < N * N * .004) throw Error(t('No person found. Try a photo where the face is bigger or clearer'))
  const px = (v: number, o: number, L: number) => Math.min(L, Math.max(0, (v - o) / k)), bw = (a.box[2] - a.box[0]) * .12, bh = (a.box[3] - a.box[1]) * .12
  const x0 = Math.floor(px(a.box[0] - bw, ox, W)), y0 = Math.floor(px(a.box[1] - bh, oy, H)), x1 = Math.ceil(px(a.box[2] + bw, ox, W)), y1 = Math.ceil(px(a.box[3] + bh, oy, H)), cw = x1 - x0, ch = y1 - y0
  const sub = await crop(x0, y0, cw, ch), raw = await run(sub), two = biggest(raw, N, N), ok = two.n > N * N * .02
  const g = document.createElement('canvas'), s = Math.min(1, 1100 / Math.max(cw, ch)), w = g.width = Math.max(8, Math.round(cw * s)), h = g.height = Math.max(8, Math.round(ch * s)), c = g.getContext('2d', { willReadFrequently: true })!
  c.drawImage(sub, 0, 0, w, h); const im = c.getImageData(0, 0, w, h), I = new Float32Array(w * h), m = new Float32Array(w * h), q = N / Math.max(w, h), qx = (N - w * q) / 2, qy = (N - h * q) / 2
  const mask = ok ? two.m : null
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, p = i * 4; I[i] = (.299 * im.data[p] + .587 * im.data[p + 1] + .114 * im.data[p + 2]) / 255
    if (mask) m[i] = at(mask, x * q + qx, y * q + qy); else m[i] = at(a.m, (x / s + x0) * k + ox, (y / s + y0) * k + oy)
  }
  const soft = guide(I, m, w, h, Math.max(2, Math.round(Math.max(w, h) / 130)))
  for (let i = 0; i < soft.length; i++) im.data[i * 4 + 3] = 255 * Math.min(1, Math.max(0, (soft[i] - .3) / .4))
  // the face is searched on the crop with its surroundings, before the background is removed
  const face = await loadFace().then(f => f(g)).catch(() => null)
  c.putImageData(im, 0, 0); sub.close()
  const cv = document.createElement('canvas'), z = Math.min(1, Math.max(s, .5)); cv.width = Math.round(W * z); cv.height = Math.round(H * z)
  const d = cv.getContext('2d')!; d.imageSmoothingQuality = 'high'; d.drawImage(g, x0 * z, y0 * z, cw * z, ch * z)
  const e = .03, b: Box = [x0 / W, y0 / H, x1 / W, y1 / H], f = mask ? two.box : null
  if (f) { const u = (v: number, o: number, L: number, off: number) => ((v - o) / q / s + off) / L; b[0] = u(f[0], qx, W, x0) - e; b[1] = u(f[1], qy, H, y0) - e; b[2] = u(f[2], qx, W, x0) + e; b[3] = u(f[3], qy, H, y0) + e }
  return { bmp: await createImageBitmap(cv), box: b.map(v => Math.min(1, Math.max(0, v))) as Box, face: face?.map(([x, y]) => [(x * cw + x0) / W, (y * ch + y0) / H] as Pt) }
}
function at(m: Float32Array, x: number, y: number) {
  x = Math.min(N - 1.001, Math.max(0, x)); y = Math.min(N - 1.001, Math.max(0, y)); const i = x | 0, j = y | 0, u = x - i, v = y - j, p = j * N + i
  return (m[p] * (1 - u) + m[p + 1] * u) * (1 - v) + (m[p + N] * (1 - u) + m[p + N + 1] * u) * v
}
