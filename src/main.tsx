import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/base.css'
import App from './App.tsx'
import { SessionProvider } from './lib/session.tsx'

// An open tab may still reference a chunk removed by a new deployment.
window.addEventListener('vite:preloadError', () => {
  if (!navigator.onLine) return
  const key = 'sv-page-reload'
  try {
    const lastAttempt = Number(sessionStorage.getItem(key))
    if (Date.now() - lastAttempt < 30_000) return
    sessionStorage.setItem(key, String(Date.now()))
    window.location.reload()
  } catch {
    // The route error boundary offers a manual retry if storage is unavailable.
  }
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SessionProvider>
      <App />
    </SessionProvider>
  </StrictMode>,
)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {})
  })
}
