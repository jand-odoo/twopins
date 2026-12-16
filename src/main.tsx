import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/design.css'
import './styles/shell.css'
import App from './App.tsx'

// iPhone home-screen apps with a translucent status bar report a viewport that is
// short by the status-bar height, leaving a gap at the bottom. Use the screen size.
if ((navigator as Navigator & { standalone?: boolean }).standalone) {
  const fit = () => {
    const [short, long] = [Math.min(screen.width, screen.height), Math.max(screen.width, screen.height)]
    const h = innerWidth < innerHeight ? long : short
    document.documentElement.style.setProperty('--app-height', Math.max(h, innerHeight) + 'px')
  }
  fit()
  addEventListener('resize', fit)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
