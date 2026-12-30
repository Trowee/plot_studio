import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { STYLES } from '../src/core/art'
import { setLang, t } from '../src/core/i18n'
import { PAPERS, SPEEDS, readSettings } from '../src/core/settings'
import { SR } from '../src/core/sr'

afterEach(() => setLang('en'))
const src = join(import.meta.dirname, '../src'), files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter(f => /\.tsx?$/.test(f) && !/components|sr\.ts/.test(f)).map(f => readFileSync(join(src, f), 'utf8'))
test('every text has a Serbian translation with the same blanks', () => {
  const used = files.flatMap(s => [...s.matchAll(/\bt\((?:'([^'\n]+)'|"([^"\n]+)")[,)]/g)].map(m => m[1] ?? m[2])); expect(used.length).toBeGreaterThan(200)
  const lists = [...STYLES, ...SPEEDS, ...PAPERS].flatMap(x => 'hint' in x ? [x.name, x.hint] : [x.name]).filter(x => !/^A\d$/.test(x))
  const stops = files.flatMap(s => [...s.matchAll(/(?:return|busy = |run\()\s*'([A-Z][a-z][^']+)'/g)].map(m => m[1]))
  expect([...used, ...lists, ...stops].filter(x => !(x in SR))).toEqual([])
  const blanks = (s: string) => [...s.matchAll(/\{\d\}/g)].map(String).sort().join()
  for (const [en, sr] of Object.entries(SR)) expect(blanks(sr), en).toBe(blanks(en))
})
test('no Serbian text is left outside the dictionary', () => { for (const s of files) expect(s.replace(/'đ'|'Đ'/g, '').match(/.*[čćžšđČĆŽŠĐ].*/g) ?? []).toEqual([]) })
test('switching the language, blanks and unknown texts', () => {
  expect(t('First: {0}', 'Home')).toBe('First: Home'); setLang('sr'); expect(t('First: {0}', 'Home')).toBe('Prvo: Home')
  expect(t('Printer error: 500')).toBe('Štampač je vratio grešku: 500'); expect(t('Move out of range: X')).toBe('Move out of range: X')
})
test('settings from 1.1.0 keep working', () => {
  const s = readSettings(null, { corner: 'gl', speed: 'brzo', paperId: 'svoj', pad: [270, 20] } as never)!
  expect([s.corner, s.speed, s.paperId, s.pad]).toEqual(['tl', 'fast', 'custom', [270, 20]]); expect(readSettings(null, null)).toBeNull(); expect(readSettings({ speed: 'turbo' }, { speed: 'fine' })!.speed).toBe('turbo')
})
