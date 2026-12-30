import { SR } from './sr'

/** English is written directly in the code. Serbian comes from sr.ts, keyed by the English text. */
export type Lang = 'en' | 'sr'
export const LANGS: { id: Lang; name: string }[] = [{ id: 'en', name: 'English' }, { id: 'sr', name: 'Srpski' }]
let lang: Lang = 'en'
const listeners = new Set<() => void>()
export const getLang = () => lang
export const onLang = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
export function setLang(l: Lang) { lang = l; listeners.forEach(f => f()) }

/** Translates a text; {0}, {1} are filled in. Unknown text (file names, Klipper messages) comes back unchanged. */
export function t(en: string, ...v: (string | number)[]): string {
  let s = en
  if (lang === 'sr') {
    const i = en.indexOf(': '), head = i > 0 && !v.length && !(en in SR) ? SR[en.slice(0, i) + ': {0}'] : undefined
    if (head) return head.replace('{0}', () => en.slice(i + 2))
    s = SR[en] ?? en
  }
  return v.length ? s.replace(/\{(\d)\}/g, (_, i) => String(v[+i])) : s
}
const loc = () => lang === 'sr' ? 'sr-Latn' : 'en'
export const num = (v: number, d = 1) => v.toLocaleString(loc(), { maximumFractionDigits: d })
/** 2026-12-30 -> "Dec 30, 2026". */
export const day = (when: string) => {
  const old = when.match(/^(\d+)\. (\d+)\. (\d{4})\.$/), iso = old ? `${old[3]}-${old[2].padStart(2, '0')}-${old[1].padStart(2, '0')}` : when      // the form used up to 1.1.0
  return /^\d{4}-\d\d-\d\d$/.test(iso) ? new Date(iso + 'T12:00').toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric' }) : iso
}
