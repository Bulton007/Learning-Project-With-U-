import { useContext, useState } from 'react'
import { AlertTriangle, Bell, CheckCheck, ChevronRight, Package, RefreshCw, Truck, Wallet } from 'lucide-react'
import { Details, Pages, ReadState, Session, useRead } from './reads'

const names = {
  scheduled: 'Delivery time confirmed', placed: 'Order placed', paid: 'Payment received', failed: 'Payment failed',
  item_received: 'Return received', item_inspected: 'Inspection complete', item_refunded: 'Item refund recorded',
  item_declined: 'Return declined',
  review: 'Payment needs review', voided: 'Order cancelled', refunded: 'Payment refunded',
  accept: 'Order accepted', pack: 'Items packed', dispatch: 'Shipment on the way',
  deliver: 'Delivery confirmed', return: 'Return received',
  low: 'Low stock', empty: 'Out of stock', due: 'Arriving soon', late: 'Delivery overdue',
}

function noticeIcon(kind) {
  if (['empty', 'late', 'review', 'failed'].includes(kind)) return AlertTriangle
  if (['due', 'scheduled', 'dispatch', 'deliver'].includes(kind)) return Truck
  if (['paid', 'refunded'].includes(kind)) return Wallet
  return Package
}

function description(row) {
  if (!row.sku) return [row.reference, row.seller].filter(Boolean).join(' · ')
  return [row.product, row.sku, row.warehouse, row.expected_on
    ? row.quantity + ' incoming · ' + row.reference + ' · ' + row.expected_on
    : row.quantity + ' available'].join(' · ')
}

export default function Notifications({ base = '', openItem }) {
  const { client, check } = useContext(Session)
  const [open, show] = useState(false)
  const [unread, filter] = useState(false)
  const [page, change] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const path = base + 'notifications'
  const read = useRead(path + '?' + new URLSearchParams({ offset: page * 15, unread }))
  const rows = read.rows || []
  const count = rows[0]?.unread_count || 0
  const keys = rows.filter(row => row.unread).map(row => row.notice_key)
  const title = base ? 'Stock alerts' : 'Notifications'

  function close() {
    show(false)
    filter(false)
    change(0)
    setError('')
  }

  async function acknowledge(ids, row) {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      if (ids.length) {
        const result = await fetch('/api/v1/' + path + '/read', {
          method: 'POST', mode: 'same-origin', cache: 'no-store',
          headers: { 'Content-Type': 'application/json', 'X-ByteBay-Client': client },
          body: JSON.stringify({ ids }), signal: AbortSignal.timeout(10000),
        })
        if (result.status === 401 || result.status === 403) {
          check()
          close()
          return
        }
        if (!result.ok) throw new Error()
        read.retry?.()
      }
      if (row) {
        close()
        openItem(row)
      } else if (unread) change(0)
    } catch {
      setError('Couldn’t save your read status. Try again.')
    } finally {
      setSaving(false)
    }
  }

  return <>
    <button className="dash-action" aria-label={title} onClick={() => { show(true); read.retry?.() }}>
      <Bell size={16}/>{title}
      {count > 0 && <span className="rounded-full bg-brand/10 px-2 font-bold text-brand">{count}</span>}
    </button>
    {open && <Details title={title} busy={saving} close={close}>
      <div className="flex flex-wrap items-center gap-2">
        {['All', 'Unread'].map((name, i) => <button className="dash-action aria-pressed:border-brand aria-pressed:text-brand"
          aria-pressed={unread === !!i} key={name} disabled={saving}
          onClick={() => { filter(!!i); change(0) }}>{name}</button>)}
        <button className="dash-action ml-auto" disabled={saving || read.pending} onClick={read.retry}
          aria-label="Refresh notifications"><RefreshCw size={15}/></button>
      </div>
      <div className="my-3 flex flex-wrap items-center justify-between gap-2 text-sm">
        {read.rows && <span className="text-muted">{count} unread</span>}
        {keys.length > 0 && <button className="flex items-center gap-1 font-bold text-brand" disabled={saving}
          onClick={() => acknowledge(keys)}><CheckCheck size={16}/>Mark page read</button>}
      </div>
      {error && <p role="alert" className="text-alert">{error}</p>}
      <ReadState read={read} noun="notifications"/>
      {read.rows && !rows.length && <p className="rounded-2xl bg-surface p-6 text-center text-sm text-muted">
        {page ? 'No more updates.' : unread ? 'You’re all caught up.' : base ? 'No stock alerts.' : 'New order and payment updates will appear here.'}
      </p>}
      {rows.map(row => {
        const Icon = noticeIcon(row.kind)
        return <button key={row.notice_key} disabled={saving} onClick={() => acknowledge(row.unread ? [row.notice_key] : [], row)}
          className="flex w-full items-center gap-3 border-t border-line py-4 text-left text-sm hover:text-brand">
          <span className={'rounded-xl p-2 ' + (row.unread ? 'bg-brand/10 text-brand' : 'bg-surface text-muted')}><Icon size={18}/></span>
          <span className="min-w-0 grow [overflow-wrap:anywhere]">
            <b>{names[row.kind]}</b>{row.unread && <span className="ml-2 text-xs font-bold text-brand">New</span>}
            <span className="mt-1 block text-xs text-muted">{description(row)}</span>
            {row.created_at && <time className="mt-1 block text-xs text-muted" dateTime={row.created_at}>{new Date(row.created_at).toLocaleString()}</time>}
          </span>
          <ChevronRight className="shrink-0" size={16}/>
        </button>
      })}
      {!saving && <Pages page={page} change={change} next={rows[0]?.filtered_count > (page + 1) * 15}/>}
    </Details>}
  </>
}
