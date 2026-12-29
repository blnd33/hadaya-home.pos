import { createRoot } from 'react-dom/client'
import '@fontsource-variable/cairo/wght.css'
import './styles/tokens.css'
import './styles/parts.css'
import './styles/shell.css'
import './styles/pages.css'
import './styles/print.css'
import { AppProvider } from './store.jsx'
import App from './App.jsx'
createRoot(document.getElementById('root')).render(<AppProvider><App /></AppProvider>)

// Tills stay open for days: look for a new version every 10 minutes, and switch to it only
// between sales and never over something half typed.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const had = !!navigator.serviceWorker.controller
  let ready = false
  const swap = () => {
    const cart = JSON.parse(localStorage.cart || '{}')
    if (ready && !cart.lines?.length && !document.querySelector('dialog[open], .soldbox, .savebar') && !document.activeElement?.value) location.reload()
  }
  navigator.serviceWorker.addEventListener('controllerchange', () => { ready = had; swap() })
  setInterval(swap, 30e3)
  setInterval(() => navigator.serviceWorker.getRegistration().then(r => r?.update()).catch(() => {}), 600e3)
}
