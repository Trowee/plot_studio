import { expect, test } from 'vitest'
import { JsRunner } from '../src/core/runner'
import { CFG, include, included } from '../src/core/solo'
import { solo } from './solo'
solo(n => new JsRunner(() => n, undefined, 60))
test('the include line keeps the rest of printer.cfg as it was', () => {
  expect(include('# a $& b\r\n[mcu]\r\nx: [1]\r\n')).toBe('# a $& b\r\n[include plot_studio.cfg]\r\n[mcu]\r\nx: [1]\r\n'); expect(included(include('[mcu]\n'))).toBe(true); expect(included('#[include plot_studio.cfg]\n')).toBe(false)
  expect(CFG).toContain("g.replace('|', '\\n')"); expect(CFG.split('\n').filter(l => l.startsWith(' ') && /[;#]/.test(l))).toEqual([])   // Klipper cuts those off as comments
})
