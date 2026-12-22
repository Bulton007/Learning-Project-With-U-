import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { CheckCircle2, ChevronRight, Clock3, QrCode, RefreshCw, Search } from 'lucide-react'
import { Details, Pages, ReadState, Session, useRead } from './reads'
import { money } from './money'
import './payments.css'

const date = value => new Date(value).toLocaleString()
const label = p => p.reviewed ? 'Needs review' : {
  pending: 'Pending', voided: 'Voided', paid: 'Paid', refunded: 'Refunded', failed: 'Failed',
}[p.status] || 'Checking'
const method = row => row.method === 'cash_on_delivery' ? 'Cash on delivery' : 'Bakong KHQR'

export function BakongPayment({ orderId, base = '', initial, onChange }) {
  const { client, check } = useContext(Session)
  const [payment, setPayment] = useState(initial)
  const [failure, setFailure] = useState(false)
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now)
  const request = useRef(null)
  const manager = !!base
  const refresh = useCallback(async () => {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    try {
      const res = await fetch('/api/v1/' + base + 'payments/' + orderId + '/verify', {
        method: 'POST', mode: 'same-origin', cache: 'no-store',
        headers: { 'X-ByteBay-Client': client },
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
      })
      if (res.status === 401) check()
      if (!res.ok) throw new Error()
      const next = await res.json()
      if (controller.signal.aborted || next.order_id !== orderId) throw new Error()
      setPayment(next)
      setFailure(false)
      if (next.status !== 'pending') onChange?.()
    } catch {
      if (!controller.signal.aborted) setFailure(true)
    } finally {
      if (request.current === controller) {
        request.current = null
        setBusy(false)
      }
    }
  }, [base, client, check, orderId, onChange])
  const pending = !payment || payment.status === 'pending'
  const review = !!payment?.reviewed
  useEffect(() => {
    if (manager || !pending || review) return
    refresh()
    const timer = setInterval(() => { if (!document.hidden) refresh() }, 10000)
    const tick = setInterval(() => setNow(Date.now()), 1000)
    return () => { clearInterval(timer); clearInterval(tick) }
  }, [manager, pending, review, refresh])
  useEffect(() => () => { request.current?.abort(); request.current = null }, [])
  const left = Math.max(0, Math.ceil((Date.parse(payment?.expires_at) - now) / 1000))
  const image = !manager && pending && !review && left > 0 && payment?.image
  return <section className="bb-pay" aria-label="Bakong payment">
    <span className="bb-tag">{payment?.provider === 'sit' ? 'Test only' :
      image ? 'Scan to pay' : 'Payment details'}</span>
    <h3><QrCode size={21}/> Bakong KHQR</h3>
    {image && <div className="bb-code">
      <img src={'data:image/png;base64,' + image} alt="Scan this KHQR in your banking app"/>
    </div>}
    {payment?.status === 'paid' && <span className="bb-verified"><CheckCircle2 size={44}/></span>}
    {!failure && !manager && pending && !review && !image && left !== 0 && <div className="checkout-rail"/>}
    {payment && <strong>{money(payment.amount_khr)}</strong>}
    <span className="text-xs text-muted">{payment?.reference}</span>
    {image && <>
      <b className="flex items-center gap-2"><Clock3 size={15}/> {Math.floor(left / 60)}:{String(left % 60).padStart(2,'0')} left</b>
      <p>Scan with your banking app.<br/>Check the recipient and amount before paying.</p>
    </>}
    <p role="status">{review ? 'Needs review. Keep your receipt and do not pay again.' :
      pending && !manager && left === 0 ? 'Code expired. Checking for a final transfer. Do not pay again.' :
      payment?.status === 'paid' ? 'Payment verified' : payment?.status === 'voided' ?
      'Payment closed. Reserved stock released.' : image ? null : payment ? label(payment) : 'Preparing payment…'}</p>
    {failure && <p className="text-alert" role="alert">Verification unavailable. If you paid, keep your receipt and check again.</p>}
    {pending && <button className="bb-verify" disabled={busy} onClick={refresh}>
      <RefreshCw className={busy ? 'account-spin' : ''} size={16}/>{busy ? 'Checking…' : 'Verify payment'}</button>}
    {image && <a className="text-brand font-bold" href={'data:image/png;base64,' + image} download="ByteBay-KHQR.png">Save QR image</a>}
    {payment?.bank_hash && <p className="text-xs text-muted">Bank reference<br/>{payment.bank_hash}</p>}
  </section>
}

export default function Payments({ base = '' }) {
  const [state, setState] = useState('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [selected, select] = useState(null)
  const query = new URLSearchParams({ state, search: search.trim(), offset: page * 20, limit: 20 })
  const history = useRead(base + 'payments?' + query, search ? 250 : 0)
  return <section className="mt-6 rounded-3xl border border-line bg-panel p-5 sm:p-7">
    <div className="flex flex-wrap justify-between gap-3">
      <h2 className="text-xl">{base ? 'Payments' : 'Transaction history'}</h2>
      <button className="dash-action" disabled={!history.retry} onClick={history.retry}><RefreshCw size={15}/>Refresh payments</button>
    </div>
    {base && <p className="mt-2 text-sm text-muted">Amounts include this store’s delivery fee. Verify pending transfers here. Manage cash collections in Orders.</p>}
    <div className="my-4 flex flex-wrap gap-3">
      <label className="flex min-w-0 grow items-center gap-2 rounded-xl border border-line px-3">
        <Search size={16}/><input className="min-w-0 grow py-3 text-sm" aria-label="Search payments"
          maxLength={100} placeholder="Order or transaction ID" value={search}
          onChange={e => { setSearch(e.target.value); setPage(0) }}/>
      </label>
      <select className="dash-select" aria-label="Filter payments" value={state}
        onChange={e => { setState(e.target.value); setPage(0) }}>
        {['all','pending','paid','review','voided','refunded','failed'].map(s =>
          <option value={s} key={s}>{s === 'all' ? 'All payments' : s === 'review' ? 'Needs review' : label({ status: s })}</option>)}
      </select>
    </div>
    <ReadState read={history} noun="payments"/>
    {history.rows?.length === 0 && <p className="text-muted">No payments in this view.</p>}
    {history.rows?.map(row => <button key={row.order_id} onClick={() => select(row)}
      className="flex w-full flex-wrap items-center gap-3 border-t border-line py-4 text-left text-sm hover:text-brand">
      <span className="grow"><b>{row.reference}</b>
        <small className="block text-muted">{method(row)} {row.provider === 'sit' && '· Test'} · {date(row.created_at)}</small></span>
      <b className={row.reviewed ? 'text-alert' : row.status === 'paid' ? 'text-good' : 'text-brand'}>{label(row)}</b>
      {Number(row.refunded_khr) > 0 && <span>Net · {money(row.net_khr)}</span>}
      <b className="tabular-nums">{money(row.amount_khr)}</b><ChevronRight size={16}/>
    </button>)}
    <Pages page={page} change={setPage} next={history.rows?.[0]?.filtered_count > (page + 1) * 20}/>
    {selected && <Details title="Payment details" close={() => { select(null); history.retry?.() }}>
      {selected.method === 'khqr' ?
        <BakongPayment base={base} initial={selected} orderId={selected.order_id}/> :
        <div className="grid gap-2"><b>{selected.reference}</b><p>Cash on delivery · {label(selected)}</p>
          <strong className="text-2xl">{money(selected.amount_khr)}</strong></div>}
      {Number(selected.refunded_khr) > 0 && <div className="mt-3 rounded-xl bg-surface p-3 text-sm">
        <p>Refunded · {money(selected.refunded_khr)}</p><b>Net amount · {money(selected.net_khr)}</b>
      </div>}
      <p className="mt-4 text-sm text-muted">{date(selected.created_at)}</p>
      {selected.transaction_id && <p className="text-sm">Transaction · {selected.transaction_id}</p>}
    </Details>}
  </section>
}
