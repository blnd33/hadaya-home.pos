import { createRoot } from 'react-dom/client'
import '@fontsource-variable/cairo/wght.css'
import './styles.css'
import { AppProvider } from './store.jsx'
import App from './App.jsx'
createRoot(document.getElementById('root')).render(<AppProvider><App /></AppProvider>)

// Tills stay open for days: look for a new version hourly, and switch to it only between sales.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const had = !!navigator.serviceWorker.controller
  let ready = false
  const swap = () => {
    const cart = JSON.parse(localStorage.cart || '{}')
    if (ready && !cart.lines?.length && !document.querySelector('dialog[open], .soldbox')) location.reload()
  }
  navigator.serviceWorker.addEventListener('controllerchange', () => { ready = had; swap() })
  setInterval(swap, 30e3)
  setInterval(() => navigator.serviceWorker.getRegistration().then(r => r?.update()).catch(() => {}), 3600e3)
}
