import type { Job } from './runner'

/**
 * The add-on for Klipper. The app sends it the whole drawing and the printer draws it alone, so losing the network, the phone or the computer changes nothing.
 * It is not a normal print file on purpose: the Neptune screen reacts to every print (loads its own bed mesh, runs PRINT_START, pauses when there is no filament).
 *
 * run: 0 receiving, 1 drawing, 2 done, 3 paused, 4 stopped. d holds the packets that are still to be drawn, i is the next one. a and b are the start and the last step in seconds.
 */
export const HELPER = 1, FILE = 'plot_studio.cfg'
const set = (k: string, v: string) => `SET_GCODE_VARIABLE MACRO=_PLOT_STUDIO VARIABLE=${k} VALUE=${v}`
export const CFG = `# Added by the Plot Studio app. It keeps a drawing in memory and draws it even when the app is closed.
# To remove it, delete this file and the line [include ${FILE}] in printer.cfg.
[gcode_macro _PLOT_STUDIO]
description: Draws what the Plot Studio app sent
variable_v: ${HELPER}
variable_job: ''
variable_run: 0
variable_i: 0
variable_n: 0
variable_a: 0
variable_b: 0
variable_d: {}
gcode:
  {% if params.STEP is defined %}
    {% if run == 1 and i < n %}
      {% set g = d.pop(i, '') %}
      {g.replace('|', '\\n')}
      ${set('i', '{i + 1}')}
      ${set('b', '{printer.toolhead.print_time|round(1)}')}
      {% if i + 1 < n %}
        UPDATE_DELAYED_GCODE ID=_PLOT_STUDIO_NEXT DURATION=0.001
      {% else %}
        ${set('run', '2')}
      {% endif %}
    {% endif %}
  {% elif params.JOB is defined %}
    {% if run == 1 %}
      {action_raise_error('A drawing is already running')}
    {% endif %}
    {% set _ = d.clear() %}
    ${set('job', `"'{params.JOB}'"`)}
    ${set('run', '0')}
    ${set('i', '0')}
    ${set('n', '0')}
  {% elif params.ID|default('') != job %}
    {action_raise_error('The printer no longer has this drawing')}
  {% elif params.K is defined %}
    {% if run < 2 and params.K|int >= i %}
      {% set _ = d.update({params.K|int: params.G}) %}
    {% endif %}
  {% elif params.START is defined %}
    {% if run == 0 %}
      {% if d|length != params.START|int %}
        {action_raise_error('The drawing did not arrive whole')}
      {% endif %}
      ${set('n', '{params.START|int}')}
      ${set('a', '{printer.toolhead.estimated_print_time|round(1)}')}
      ${set('b', '{printer.toolhead.estimated_print_time|round(1)}')}
      ${set('run', '1')}
      UPDATE_DELAYED_GCODE ID=_PLOT_STUDIO_NEXT DURATION=0.01
    {% endif %}
  {% elif params.HALT is defined and run < 2 %}
    {% set _ = d.clear() %}
    ${set('run', '{params.HALT|int}')}
  {% endif %}

[delayed_gcode _PLOT_STUDIO_NEXT]
gcode:
  _PLOT_STUDIO STEP=1
`

export interface Helper { v: number; job: string; run: number; i: number; n: number; a: number; b: number }
export const SQ = 'gcode_macro%20_PLOT_STUDIO=v,job,run,i,n,a,b'
/** What the add-on says, or null when it is not on the printer. */
export const helper = (st: any): Helper | null => { const h = st?.['gcode_macro _PLOT_STUDIO']; return h && h.v >= 1 ? h : null }

/** Packets the printer gets: preparation, the lines, raising and parking. Packet k = 1 is line packet `start`. */
export const count = (j: Job) => j.g.length - j.start + 2
export const packet = (j: Job, k: number) => k === 0 ? j.pre : k > j.g.length - j.start ? `${j.lift}\n${j.park}` : (k === 1 && j.re[j.start] ? j.re[j.start] + '\n' : '') + j.g[j.start + k - 1]
export const put = (j: Job, k: number) => `_PLOT_STUDIO K=${k} ID=${j.id} G="${packet(j, k).replace(/\n/g, '|')}"`
export const halt = (id: string, w: 'pause' | 'stop') => `_PLOT_STUDIO HALT=${w === 'stop' ? 4 : 3} ID=${id}`
/** The include line goes before the first section, everything else stays as it was. */
export const include = (cfg: string) => cfg.replace(/^\[/m, () => `[include ${FILE}]${cfg.includes('\r\n') ? '\r\n' : '\n'}[`)
export const included = (cfg: string) => /^\[include (\.\/)?plot_studio\.cfg\]/m.test(cfg)
