import { t } from './core/i18n'
import { useCallback, useEffect, useState } from 'react'
import { Download, OctagonX, PenTool, RefreshCw, Settings2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Toaster } from '@/components/ui/sonner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { squareRect } from '@/core/printer'
import { paperSize } from '@/core/settings'
import { cn } from '@/lib/utils'
import { KIND, bars, checkUpdate, installUpdate, leave, onBack, type Release } from '@/platform'
import { act, getHost, printer, startPolling, usePrinter, useLanguage } from '@/store'
import { useStudio } from '@/studio'
import { ArtPanel } from '@/ui/art'
import { BedMap } from '@/ui/bits'
import { Board } from '@/ui/board'
import { Cam, DrawPanel, nextStep, type StepId } from '@/ui/draw'
import { Preview } from '@/ui/preview'
import { ConnectBox, SettingsBox, type Theme } from '@/ui/settings'

function useTheme() {
  const [t, set] = useState<Theme>(() => (localStorage.getItem('theme') as Theme) ?? 'system')
  useEffect(() => {
    localStorage.setItem('theme', t); const m = matchMedia('(prefers-color-scheme: dark)'), f = () => { const d = t === 'dark' || (t === 'system' && m.matches); document.documentElement.classList.toggle('dark', d); document.querySelector('meta[name=theme-color]')?.setAttribute('content', d ? '#18181b' : '#ffffff'); bars(d) }
    f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f)
  }, [t])
  return [t, set] as const
}
function useUpdate() {
  const [rel, setRel] = useState<Release | null>(null), [pct, setPct] = useState<number | null>(null), [looking, setLooking] = useState(false)
  const look = useCallback(async (loud = false) => { setLooking(true); try { const r = await checkUpdate(); setRel(r); if (loud && !r) toast.success(t('You have the latest version')) } catch (e) { if (loud) toast.error(t((e as Error).message)) } finally { setLooking(false) } }, [])
  useEffect(() => { if (KIND === 'web') return; void look(); const t = setInterval(() => void look(), 6 * 3600e3); return () => clearInterval(t) }, [look])
  const go = async () => { if (!rel) return; if (printer.get().busy) return void toast.error(t('Wait for the printer to finish, then update')); setPct(0); try { await installUpdate(rel, setPct) } catch (e) { toast.error(t((e as Error).message)) } finally { setPct(null) } }
  return { rel, pct, looking, look, go }
}

export function App() {
  useLanguage(); const p = usePrinter(), st = useStudio(p.s), up = useUpdate(), [theme, setTheme] = useTheme()
  const [tab, setTab] = useState<'art' | 'draw'>('art'), [rub, setRub] = useState(false), [brush, setBrush] = useState(6), [conf, setConf] = useState(false), [conn, setConn] = useState(false), [cam, setCam] = useState(false), [board, setBoard] = useState(false), [step, setStep] = useState<StepId>('home')
  const need = nextStep(p), run = p.busy === 'Plotting', job = run || p.job?.state === 'paused' ? p.job : null
  useEffect(startPolling, [])
  useEffect(() => setStep(s => s === 'pen' && need === 'go' ? s : need), [need])                                                                          // a finished step opens the next one
  useEffect(() => { if (run) { setTab('draw'); setRub(false); setBoard(false); st.setHold(false) } }, [run])
  useEffect(() => { if (KIND === 'desktop' && document.hidden && p.job && ['done', 'error'].includes(p.job.state)) new Notification(p.job.state === 'done' ? t('Drawing finished') : t('Drawing stopped')) }, [p.job?.state])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (p.err) toast.error(t(p.err), { id: 'err', duration: 12000, onDismiss: () => printer.clearErr(), onAutoClose: () => printer.clearErr() }) }, [p.err])
  useEffect(() => { if (p.msg && !p.busy) toast(p.msg, { id: 'msg' }) }, [p.msg, p.busy])
  useEffect(() => { onBack(() => { const d = document.querySelector<HTMLElement>('[data-slot=dialog-close],[data-slot=alert-dialog-cancel]'); if (d) d.click(); else leave() }) }, [])
  useEffect(() => {
    const over = (e: DragEvent) => e.preventDefault(), drop = (e: DragEvent) => { e.preventDefault(); const f = e.dataTransfer?.files[0]; if (f) { setTab('art'); void act(() => st.openFile(f)) } }, paste = (e: ClipboardEvent) => { const f = e.clipboardData?.files[0]; if (f) { setTab('art'); void act(() => st.openFile(f)) } }
    addEventListener('dragover', over); addEventListener('drop', drop); addEventListener('paste', paste); return () => { removeEventListener('dragover', over); removeEventListener('drop', drop); removeEventListener('paste', paste) }
  }, [st.openFile])                                                                                               // eslint-disable-line react-hooks/exhaustive-deps

  const s = p.s, live = p.online && p.ready
  const [W, H] = job ? [job.plan.w, job.plan.h] : paperSize(s)
  const map = tab === 'draw' && !job && live && !p.other && (step === 'pad' || step === 'paper'), cams = cam && tab === 'draw' && p.online
  const state = !getHost() ? [t('Connect printer'), 'bg-zinc-400'] : !p.online ? [t('Offline'), 'bg-rose-500'] : !p.ready ? [t('Stopped'), 'bg-rose-500'] : p.busy || p.other ? [t(p.busy ?? p.other!.name), 'bg-sky-500 animate-pulse'] : p.homed ? [t('Ready'), 'bg-emerald-500'] : [t('Connected'), 'bg-amber-500']
  const upBtn = up.rel ? <Button size="sm" disabled={up.pct !== null} onClick={() => void up.go()}><Download />{up.pct === null ? t('Update to {0}', up.rel.version) : t('Downloading {0}%', up.pct)}</Button> : null
  return (
    <div className="flex h-dvh flex-col bg-background pt-[var(--safe-area-inset-top,env(safe-area-inset-top,0px))] text-foreground">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b px-3">
        <PenTool className="size-5 shrink-0" /><h1 className="font-semibold max-sm:sr-only">Plot Studio</h1>
        <Button variant="ghost" className="min-w-0 px-2" onClick={() => setConn(true)}><i className={cn('size-2.5 shrink-0 rounded-full', state[1])} /><span className="truncate">{state[0]}</span></Button>
        <span className="flex-1" />
        <span className="max-sm:hidden">{upBtn}</span>
        {live && <Button variant="destructive" size="sm" className="h-10" onClick={() => act(() => printer.estop())}><OctagonX />{t('Emergency stop')}</Button>}
        <Button variant="ghost" size="icon" aria-label={t('Settings')} className="relative" onClick={() => setConf(true)}><Settings2 className="size-5" /></Button>
      </header>
      {up.rel && <div className="flex items-center justify-between gap-2 border-b bg-muted px-3 py-2 sm:hidden"><span className="text-sm font-medium">{t('New version')}</span>{upBtn}</div>}
      <main className="grid min-h-0 flex-1 grid-rows-[minmax(0,40%)_minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_27rem] lg:grid-rows-1">
        <div className="relative min-h-0 bg-muted">
          {cams ? <Cam /> : map ? <BedMap /> : <Preview planned={job ? { plan: job.plan, lay: st.lay } : st.planned} lay={st.lay} W={W} H={H} margin={s.margin} square={s.padMode === 'paper' ? squareRect(s, W, H) : null} done={job ? job.line : null} mode={job ? 'view' : rub ? 'rub' : 'move'} brush={brush} onLay={st.setLay}
            onRub={(q, r, start) => { const m = st.planned; if (m) st.eraseMm(m.plan, q, r, start) }} />}
          {st.busy && !map && !cams && <span className="absolute top-3 left-3 flex items-center gap-2 rounded-full bg-background px-3 py-1.5 text-sm shadow"><RefreshCw className="size-4 animate-spin" />{t('Drawing preview')}</span>}
          {st.planErr && !map && !cams && !job && <span role="alert" className="absolute inset-x-3 bottom-3 rounded-lg bg-background p-3 text-sm shadow">{st.planErr}</span>}
        </div>
        <Tabs value={tab} onValueChange={v => setTab(v as 'art' | 'draw')} className="min-h-0 gap-0 border-t lg:border-t-0 lg:border-l">
          <div className="shrink-0 border-b p-2"><TabsList className="h-12! w-full"><TabsTrigger value="art" className="text-base">{t('Drawing')}</TabsTrigger><TabsTrigger value="draw" className="text-base">{t('Printer')}</TabsTrigger></TabsList></div>
          <TabsContent value="art" className="min-h-0 overflow-y-auto overscroll-contain p-4 pb-[calc(1rem+var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px)))]"><ArtPanel st={st} rub={rub} setRub={setRub} brush={brush} setBrush={setBrush} paint={() => { setRub(false); st.setHold(true); setBoard(true) }} next={() => { setTab('draw'); setStep(need) }} /></TabsContent>
          <TabsContent value="draw" className="min-h-0 overflow-y-auto overscroll-contain p-4 pb-[calc(1rem+var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px)))]"><DrawPanel planned={st.planned} planErr={st.planErr} step={step} setStep={setStep} toArt={() => setTab('art')} connect={() => setConn(true)} cam={cam} setCam={setCam} /></TabsContent>
        </Tabs>
      </main>
      {board && st.box && <Board st={st} box={st.box} W={W} H={H} margin={s.margin} close={() => { setBoard(false); st.setHold(false) }} />}
      <ConnectBox open={conn} close={() => setConn(false)} />
      <SettingsBox open={conf} close={() => setConf(false)} theme={theme} setTheme={setTheme} update={upBtn ?? <Button variant="outline" size="sm" disabled={up.looking} onClick={() => void up.look(true)}><RefreshCw className={cn(up.looking && 'animate-spin')} />{t('Check for updates')}</Button>} />
      <Toaster theme={theme} position="top-center" offset={{ top: 64 }} mobileOffset={{ top: 64 }} closeButton icons={{ close: <X className="size-3" /> }} />
    </div>
  )
}
