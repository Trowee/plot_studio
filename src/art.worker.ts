import { makeArt, type ArtOpts, type Gray, type StyleId } from './core/art'
self.onmessage = (e: MessageEvent<{ n: number; id: StyleId; im: Gray; o: ArtOpts }>) => {
  const { n, id, im, o } = e.data
  try { self.postMessage({ n, id, lines: makeArt(id, im, o) }) } catch (x) { self.postMessage({ n, id, err: String(x) }) }
}
