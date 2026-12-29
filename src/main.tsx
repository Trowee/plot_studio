import { Component, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { printer } from './store'
import './index.css'

/** Ako ekran pukne usred crtanja, štampač i dalje mora da se zaustavi jednim dodirom. */
class Guard extends Component<{ children: ReactNode }, { err: string }> {
  state = { err: '' }
  static getDerivedStateFromError(e: unknown) { return { err: e instanceof Error ? e.message : String(e) } }
  render() {
    if (!this.state.err) return this.props.children
    return <div className="grid min-h-dvh place-content-center gap-3 p-6"><h1 className="text-xl font-semibold">Ekran se zaglavio</h1><p className="max-w-sm">Ako štampač crta, nastavlja da crta.</p><p className="max-w-sm text-sm opacity-60">{this.state.err}</p>
      <button className="h-13 rounded-lg bg-primary font-medium text-primary-foreground" onClick={() => this.setState({ err: '' })}>Vrati ekran</button>
      <button className="h-13 rounded-lg border font-medium" onClick={() => void printer.pause()}>Pauziraj crtanje</button>
      <button className="h-13 rounded-lg bg-red-600 font-medium text-white" onClick={() => void printer.estop()}>Hitno stani</button></div>
  }
}
createRoot(document.getElementById('root')!).render(<Guard><App /></Guard>)
