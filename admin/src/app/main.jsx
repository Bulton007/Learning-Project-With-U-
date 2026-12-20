import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Moon, Sun } from 'lucide-react'
import Dashboard from '../features/dashboard/Dashboard'
import './theme.css'

function App() {
  const [dark, setDark] = useState(() => {
    try { return localStorage.getItem('bytebay:mode') !== 'light' }
    catch { return true }
  })

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    try { localStorage.setItem('bytebay:mode', dark ? 'dark' : 'light') }
    catch { /* Private sessions can still toggle the theme. */ }
  }, [dark])

  const ThemeIcon = dark ? Sun : Moon
  return (
    <div className="mx-auto max-w-6xl px-4 pb-14 sm:px-8">
      <header className="flex items-center justify-between border-b border-line py-5">
        <a href="/dashboard" className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <svg width="33" height="32" viewBox="0 0 42 40" aria-hidden="true">
            <defs><linearGradient id="brand" x2=".9" y2=".85">
              <stop stopColor="#ddd4ff"/><stop offset=".52" stopColor="#a888ff"/>
              <stop offset="1" stopColor="#714afe"/>
            </linearGradient></defs>
            <path fill="url(#brand)" d="M11 2H29C40 2 44 14 33 20C41 26 34 38 23 38H1L6 21H16L13 30H23C28 30 29 24 24 24H18L20 16H27C32 16 34 10 29 10H19L17 17H7Z"/>
          </svg>
          ByteBay
        </a>
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-muted">Demo data</span>
          <button aria-label={dark ? 'Light mode' : 'Dark mode'} onClick={() => setDark(!dark)}
            className="rounded-full border border-line bg-panel p-3 hover:text-brand">
            <ThemeIcon size={19} />
          </button>
        </div>
      </header>
      <main><Dashboard /></main>
    </div>
  )
}

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>)
