import { useContext, useState } from 'react'
import { Banknote, ChevronRight, Inbox, MapPin, PackageCheck, Search, Truck } from 'lucide-react'
import { Details, Pages, ReadState, Refresh, Session, useRead } from '../../../../shared/dashboard/reads'
import { money } from '../../../../shared/dashboard/money'
import { Field, WriteForm } from '../operations/forms'
import { actionData, flow, netCash, stages } from './workflow'

const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const eventNames = Object.fromEntries(Object.values(flow).map(step => [step.action, step.event]))

function Summary({ summary, choose }) {
  const row = summary.rows?.[0]
  if (!row) return <ReadState read={summary} noun="sales summary"/>
  const stats = [
    [Inbox, 'New orders', row.incoming, 'New'],
    [Truck, 'In transit', row.in_transit, 'Shipped'],
    [Banknote, 'Cash due', money(row.due_khr), 'Delivered'],
    [PackageCheck, 'Net cash', money(netCash(row)), 'All'],
  ]
  return <>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {stats.map(([Icon, label, value, stage]) => <button key={label} onClick={() => choose(stage)}
        className="rounded-2xl border border-line bg-panel p-4 text-left hover:border-brand">
        <span className="flex items-center gap-2 text-xs font-bold text-muted"><Icon className="text-brand" size={16}/>{label}</span>
        <strong className="mt-2 block text-lg tracking-tight tabular-nums sm:text-xl">{value}</strong>
      </button>)}
    </div>
    <p className="mt-3 text-xs text-muted">All time · {row.orders} orders · {money(row.collected_khr)} collected · {money(row.refunded_khr)} refunded · Includes delivery</p>
  </>
}

function Ticket({ order }) {
  return <div className="grid gap-4 text-sm">
    <div className="flex flex-wrap justify-between gap-2">
      <strong className="text-brand">{order.stage}</strong>
      <span>{date.format(new Date(order.created_at))}</span>
    </div>
    {order.method === 'khqr' && <p>Bakong KHQR · {order.payment_status}</p>}
    {order.recipient && <div className="flex items-start gap-3 rounded-2xl bg-surface p-4">
      <MapPin size={18} className="shrink-0 text-brand"/>
      <div><b>{order.recipient}</b> · {order.phone}<p>{order.address}, {order.city}</p></div>
    </div>}
    {order.tracking && <p>Tracking · <b>{order.tracking}</b></p>}
    {order.items.map((line, i) => <div key={i} className="border-b border-line pb-3">
      <div className="flex flex-wrap justify-between gap-2 font-bold">
        <span>{line.quantity} × {line.description}</span>
        <span>{money(BigInt(line.quantity) * BigInt(line.unit_price_khr))}</span>
      </div>
      <p className="mt-1 text-xs text-muted">{line.sku} · {line.warehouse}</p>
    </div>)}
    <dl className="grid grid-cols-[1fr_auto] gap-2 text-sm">
      <dt>Items</dt><dd className="text-right">{money(order.merchandise_khr)}</dd>
      <dt>Delivery</dt><dd className="text-right">{money(order.fee_khr)}</dd>
      <dt className="font-bold">Seller total</dt><dd className="font-bold text-right">{money(order.total_khr)}</dd>
    </dl>
    {!!order.events.length && <details>
      <summary className="font-bold text-brand">Activity ({order.events.length})</summary>
      {order.events.map(event => <div key={event.action_name} className="mt-3 border-l-2 border-brand pl-3 text-xs">
        <b>{eventNames[event.action_name]}</b>{event.amount_khr != null && ' · ' + money(event.amount_khr)}
        <p className="text-muted">{event.staff} · {new Date(event.recorded_at + 'Z').toLocaleString()}</p>
        {event.note && <p>{event.note}</p>}
      </div>)}
    </details>}
  </div>
}

function OrderDialog({ id, base, seller, done, close }) {
  const path = 'orders/' + id
  const read = useRead(base + path)
  const order = read.rows?.[0]
  const step = flow[order?.stage]
  if (!order || !step || (step.manager && !seller.canManage)) {
    return <Details title={<span className="text-base sm:text-xl">{order?.reference || 'Order details'}</span>} close={close}>
      <ReadState read={read} noun="order"/>
      {read.rows && !order && <p>Order unavailable for this seller.</p>}
      {order && <Ticket order={order}/>}
      {step?.manager && <p className="mt-4 text-sm text-muted">A manager is required for the next step.</p>}
    </Details>
  }
  return <WriteForm key={order.stage} base={base} path={path + '/actions'} title={<span className="text-base sm:text-xl">{order.reference}</span>}
      submit={step.label} close={close} done={() => done(order.reference, step.event)}
      build={input => actionData(order, input)}>
    <Ticket order={order}/>
    {step.action === 'return' && <p className="text-sm text-alert">
      Only confirm after receiving every item in this shipment. Returned stock goes on inspection hold.
    </p>}
    {step.cash && <>
      <p className="text-sm text-alert">Record the full amount including delivery after the cash
        has been {step.action === 'refund' ? 'refunded' : 'collected'}. This action does not move money.</p>
      <Field label="Cash amount (KHR)" name="amount" inputMode="numeric" maxLength={16}/>
    </>}
    {step.field && <Field label={step.field} name="note" maxLength={200}/>}
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" required className="size-4 shrink-0 accent-brand"/>
      Confirm this action for all items shown
    </label>
  </WriteForm>
}

export default function Orders({ base, seller }) {
  const { check } = useContext(Session)
  const [stage, setStage] = useState('All')
  const [page, setPage] = useState(0)
  const [search, setSearch] = useState('')
  const [selected, select] = useState(null)
  const [notice, report] = useState('')
  const summary = useRead(base + 'order-summary')
  const orders = useRead(base + 'orders?' + new URLSearchParams({ stage, search: search.trim(), offset: page * 20, limit: 20 }), search ? 240 : 0)
  function filter(value) { setStage(value); setPage(0) }
  function done(reference, message) {
    select(null)
    report(reference + ' · ' + message)
    check()
  }
  return <section className="mt-6">
    <div className="op-heading mb-4">
      <h2 className="text-2xl">Customer orders</h2><Refresh time={orders.time}/>
    </div>
    <Summary summary={summary} choose={value => { setSearch(''); filter(value) }}/>
    <div className="mt-6 rounded-3xl border border-line bg-panel p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap gap-3">
        <label className="flex min-w-0 grow items-center gap-3 rounded-xl border border-line px-3">
          <Search size={17} className="shrink-0 text-muted"/>
          <input className="min-w-0 grow py-3 text-sm" placeholder="Order or tracking reference"
            aria-label="Search orders" value={search} maxLength={100}
            onChange={e => { setSearch(e.target.value); setPage(0) }}/>
        </label>
        <select className="dash-select" aria-label="Order stage" value={stage} onChange={e => filter(e.target.value)}>
          {stages.map(name => <option key={name} value={name}>{name === 'All' ? 'All stages' : name}</option>)}
        </select>
      </div>
      {notice && <p className="op-feedback" role="status">{notice}</p>}
      <ReadState read={orders} noun="customer orders"/>
      {orders.rows?.length === 0 && <p className="py-5 text-sm text-muted">No orders in this view.</p>}
      {orders.rows?.map(row => <button key={row.order_id} className="op-row w-full text-left hover:text-brand"
        onClick={() => { report(''); select(row.order_id) }}>
        <span className="grow"><b>{row.reference}</b>
          <small className="mt-1 block text-muted">{date.format(new Date(row.created_at))} · {row.units} {Number(row.units) === 1 ? 'unit' : 'units'}{row.tracking && ' · ' + row.tracking}</small>
        </span>
        <span className="rounded-full bg-brand/10 px-3 py-1.5 text-xs font-bold text-brand">{row.stage}</span>
        <b className="tabular-nums">{money(row.total_khr)}</b><ChevronRight size={17}/>
      </button>)}
      <Pages page={page} next={orders.rows?.[0]?.filtered_count > (page + 1) * 20} change={setPage}/>
    </div>
    {selected && <OrderDialog base={base} id={selected} seller={seller} close={() => select(null)} done={done}/>}
  </section>
}
