import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, LoaderCircle, RefreshCw, X } from 'lucide-react'
import './style.css'

export const Session = createContext(null)

// The shell replaces profile after each successful session check, including
// on focus. Revalidate without flashing stale rows from a previous query.
export function useRead(path, delay = 0) {
  const { profile, client, check, revision } = useContext(Session)
  const [result, setResult] = useState(null)
  const [retry, setRetry] = useState(0)
  const denied = useRef(null)
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const response = await fetch('/api/v1/' + path, {
          headers: { 'X-ByteBay-Client': client },
          credentials: path.startsWith('catalog') ? 'omit' : 'same-origin',
          cache: 'no-store',
          mode: 'same-origin',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
        })
        if (!response.ok) throw Object.assign(new Error('Dashboard read failed'), { status: response.status })
        const rows = await response.json()
        if (!Array.isArray(rows)) throw new Error('Invalid response')
        if (controller.signal.aborted) return
        denied.current = null
        setResult({ path, rows, time: new Date() })
      } catch (error) {
        if (controller.signal.aborted) return
        const forbidden = [401, 403].includes(error.status)
        setResult({ path, error: forbidden ? 'Access changed. Check your account.' : 'Couldn’t load this data.' })
        if (forbidden && denied.current !== path) {
          denied.current = path
          check()
        }
      }
    }, delay)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [path, profile, client, check, delay, retry, revision])

  const reload = useCallback(() => { setResult(null); setRetry(n => n + 1) }, [])
  if (!path || result?.path !== path) return { pending: true }
  return { ...result, retry: reload }
}

export function ReadState({ read, noun }) {
  if (read.pending) return <p className="read-state" role="status">
    <LoaderCircle className="account-spin" size={17}/>Loading {noun}…
  </p>
  if (read.error) return <div className="read-state" role="alert">
    {read.error}<button type="button" className="dash-action" onClick={read.retry}>Try again</button>
  </div>
  return null
}

export function Refresh({ time }) {
  const { check } = useContext(Session)
  const [loading, setLoading] = useState(false)
  return (
    <button disabled={loading} className="dash-action" aria-label="Refresh dashboard"
      onClick={async () => { setLoading(true); await check(); setLoading(false) }}>
      <RefreshCw size={16} className={loading ? 'account-spin' : ''}/>
      {time ? 'Updated ' + time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Refresh'}
    </button>
  )
}

export function Pages({ page, next, change }) {
  if (!page && !next) return null
  return (
    <nav aria-label="Results pages" className="mt-5 flex items-center justify-between gap-1 text-sm">
      <button type="button" className="dash-action" onClick={() => change(page - 1)} disabled={!page}>
        <ChevronLeft size={16}/>Previous
      </button>
      <span>Page {page + 1}</span>
      <button type="button" className="dash-action" onClick={() => change(page + 1)} disabled={!next}>
        Next<ChevronRight size={16}/>
      </button>
    </nav>
  )
}

export function Details({ title, close, children, busy = false }) {
  const dialog = useRef(null)
  useEffect(() => {
    const node = dialog.current
    node.showModal()
    return () => node.close()
  }, [])
  return (
    <dialog ref={dialog} className="dash-dialog" aria-labelledby="dialog-title"
      onCancel={event => { if (busy) event.preventDefault(); else close() }}
      onClick={event => { if (!busy && event.target === dialog.current) close() }}>
      <div className="p-5 sm:p-7">
        <div className="mb-5 flex items-center justify-between gap-3">
          <h2 id="dialog-title" className="text-2xl">{title}</h2>
          <button className="dash-action" aria-label="Close" disabled={busy} onClick={close}><X size={18}/></button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
