import { Component, StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/design.css'
import './styles/shell.css'
import App from './App.tsx'

declare global { interface Window { twopinsStarted?: boolean; twopinsReset?: () => void } }
window.twopinsStarted = true;   // tells the watchdog in index.html the code is running

// iPhone ignores the viewport's no-zoom setting, so stop its pinch here. The map and photo viewer
// zoom from touch and pointer events, which this leaves alone.
for (const type of ['gesturestart', 'gesturechange']) document.addEventListener(type, e => e.preventDefault(), { passive: false });

// If anything crashes while drawing, show a way out instead of a blank white screen.
class Crash extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <section className="boot">
        <img src="/favicon.svg" alt="" style={{ animation: 'none' }} />
        <p><strong>Something went wrong.</strong></p>
        <p className="boot-detail">{this.state.error.message}</p>
        <div className="boot-stuck">
          <button type="button" onClick={() => location.reload()}>Reload</button>
          <button type="button" className="quiet" onClick={() => window.twopinsReset?.()}>Reset app</button>
        </div>
      </section>
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Crash><App /></Crash>
  </StrictMode>,
)
