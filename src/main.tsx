import { t } from './core/i18n'
import { Component, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { printer } from './store'
import './index.css'

/** If the screen crashes in the middle of a drawing, the printer must still stop with one tap. */
class Guard extends Component<{ children: ReactNode }, { err: string }> {
  state = { err: '' }
  static getDerivedStateFromError(e: unknown) { return { err: e instanceof Error ? e.message : String(e) } }
  render() {
    if (!this.state.err) return this.props.children
    return <div className="grid min-h-dvh place-content-center gap-3 p-6"><h1 className="text-xl font-semibold">{t('The screen crashed')}</h1><p className="max-w-sm">{t('If the printer is drawing, it keeps drawing.')}</p><p className="max-w-sm text-sm opacity-60">{this.state.err}</p>
      <button className="h-13 rounded-lg bg-primary font-medium text-primary-foreground" onClick={() => this.setState({ err: '' })}>{t('Restore screen')}</button>
      <button className="h-13 rounded-lg border font-medium" onClick={() => void printer.pause()}>{t('Pause drawing')}</button>
      <button className="h-13 rounded-lg bg-red-600 font-medium text-white" onClick={() => void printer.estop()}>{t('Emergency stop')}</button></div>
  }
}
createRoot(document.getElementById('root')!).render(<Guard><App /></Guard>)
