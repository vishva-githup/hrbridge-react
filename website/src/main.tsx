// ENTRY POINT: the very first file the browser runs.
// It mounts our <App /> inside <div id="root"> from index.html.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import './styles/fonts.css'
import './styles/desktop.css'
import './styles/tablet.css'
import './styles/mobile.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* BrowserRouter lets us have many pages (URLs) without reloading */}
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
