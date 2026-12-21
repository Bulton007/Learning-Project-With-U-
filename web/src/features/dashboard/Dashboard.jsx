import Insights from '../../../../shared/dashboard/Insights'
import Notifications from '../../../../shared/dashboard/Notifications'
import Payments from '../../../../shared/dashboard/Payments'
import Delivery from '../orders/Delivery'
import OrderAnalytics from './OrderAnalytics'
import { useState } from 'react'
import { ArrowUpRight, ChevronRight, Heart, Laptop, Package, Truck } from 'lucide-react'
import { Details, Pages, ReadState, Refresh, useRead } from '../../../../shared/dashboard/reads'
import { money } from '../../../../shared/dashboard/money'
import { breakdown, orderStage, stages } from '../orders/tracking'
import keyboard from '../../../../shared/auth/switch.webp'

const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const orderName = order => (order.items[0]?.description || 'Order ' + order.reference) +
  (order.items.length > 1 ? ' +' + (order.items.length - 1) : '')

function OrderDetails({ order, close }) {
  const [busy, setBusy] = useState(false)
  const step = orderStage(order.status)
  return (
    <Details title={'Order ' + order.reference} close={close} busy={busy}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <b className="text-brand">{order.status}</b>
        <span className="text-muted">{date.format(new Date(order.created_at))}</span>
      </div>
      {step >= 0 && <ol className="mt-4 grid grid-cols-4 gap-1 text-[11px] sm:text-xs">
        {stages.map((stage, i) => <li key={stage} aria-current={step === i ? 'step' : undefined}
          className={'border-t-4 pt-2 ' + (i <= step ? 'border-brand text-brand' : 'border-line text-muted')}>
          {stage}
        </li>)}
      </ol>}
      <div className="my-5 border-y border-line">
        {order.items.map((line, index) => (
          <div key={index} className="py-4">
            <div className="flex flex-wrap justify-between gap-2 font-bold">
              <span>{line.description}</span><span>{line.quantity} × {money(line.unit_price_khr)}</span>
            </div>
            <p className="mt-1 text-sm text-muted">{breakdown(line).map(([label, n]) => n + ' ' + label.toLowerCase()).join(' · ')}</p>
          </div>
        ))}
      </div>
      <dl className="grid grid-cols-[1fr_auto] gap-2 text-sm text-muted">
        <dt>Items</dt><dd className="text-right">{money(order.subtotal_khr)}</dd>
        <dt>Delivery</dt><dd className="text-right">{money(order.delivery_khr)}</dd>
        <dt className="text-base font-bold text-ink">Original total</dt>
        <dd className="text-right text-base font-bold text-ink">{money(order.total_khr)}</dd>
      </dl>
      {order.items.some(line => line.cancelled || line.returned) &&
        <p className="mt-4 text-xs text-muted">The original total includes cancelled and returned items.</p>}
      <Delivery id={order.order_id} busy={busy} setBusy={setBusy}/>
    </Details>
  )
}

function SavedItems() {
  const [page, setPage] = useState(0)
  const read = useRead('saved-items?' + new URLSearchParams({ offset: page * 8, limit: 8 }))
  return (
    <aside className="min-w-0 rounded-3xl border border-line bg-panel p-5 sm:p-7">
      <h2 className="flex items-center gap-2 text-xl"><Heart className="text-brand" size={20}/>Saved items</h2>
      <ReadState read={read} noun="saved items"/>
      {read.rows?.length === 0 && <p className="mt-4 text-sm text-muted">{page ? 'No more saved items.' : 'You haven’t saved any products yet.'}</p>}
      {read.rows?.map(item => (
        <article key={item.sku_id} className="mt-4 border-t border-line pt-4">
          <h3 className="font-bold">{item.name}</h3>
          <p className="my-1 text-xs text-muted">{item.seller} · {item.sku}</p>
          <div className="flex flex-wrap justify-between gap-2 text-sm">
            <b>{money(item.price_khr)}</b>
            <span className={item.in_stock ? 'text-good' : 'text-alert'}>
              {!item.active ? 'Unavailable' : item.in_stock ? 'In stock' : 'Out of stock'}
            </span>
          </div>
        </article>
      ))}
      <Pages page={page} next={read.rows?.[0]?.total > (page + 1) * 8} change={setPage}/>
    </aside>
  )
}

export default function Dashboard() {
  const [page, setPage] = useState(0)
  const [view, setView] = useState('All')
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)
  const [selected, setSelected] = useState(null)
  const orders = useRead('orders?' + new URLSearchParams({ view, offset: page * 25, limit: 25 }))
  // The chart remains on the latest all-orders sample while the table is paged
  // or filtered. Reuse the table's initial response when its query matches.
  const alternate = view !== 'All' || page !== 0
  const overview = useRead(alternate ? 'orders?view=All&offset=0&limit=25' : null)
  const latest = orders.rows?.[0]
  const order = orders.rows?.find(item => item.order_id === selected)
  return (
    <>
      <div className="my-7 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl sm:text-4xl">My dashboard</h1>
        <div className="flex flex-wrap gap-2">
          <Notifications openItem={setNotice}/>
          <Refresh time={orders.time}/>
        </div>
      </div>
      {page === 0 && view === 'All' && orders.rows && (
        <section className="relative isolate overflow-hidden rounded-3xl bg-[#21154a] p-6 text-white sm:p-10">
          <img src={keyboard} alt="" className="absolute inset-y-0 right-0 -z-20 h-full w-3/4 object-cover object-[center_41%] sm:w-3/5"/>
          <div className="absolute inset-0 -z-10 bg-linear-to-r from-[#1a1239] via-[#311861]/85 to-transparent"/>
          <div className="max-w-[78%] sm:max-w-[60%]">
            <p className="flex items-center gap-2 text-sm font-medium text-violet-100">
              {latest ? <><Truck size={18}/>Latest order · {latest.reference}</> : <><Laptop size={18}/>ByteBay</>}
            </p>
            <h2 className="mt-4 text-3xl sm:text-4xl">{latest ? orderName(latest) : 'Your next build starts here.'}</h2>
            <p className="mt-2 text-sm text-violet-100">{latest ? latest.status + ' · ' + money(latest.total_khr)
              : 'Your order history and delivery updates will appear here.'}</p>
            {latest && <button onClick={() => setSelected(latest.order_id)}
              className="mt-6 flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-violet-950">
              View order <ArrowUpRight size={17}/>
            </button>}
          </div>
        </section>
      )}
      <Insights>
        <OrderAnalytics read={alternate ? overview : orders}/>
      </Insights>
      <div className="mt-6 grid items-start gap-5 lg:grid-cols-[2fr_1fr]">
        <section className="min-w-0 rounded-3xl border border-line bg-panel p-5 sm:p-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl">Order history</h2>
            <select className="dash-select" aria-label="Filter orders" value={view}
              onChange={event => { setView(event.target.value); setPage(0) }}>
              {['All', 'Active', 'Delivered', 'Cancelled', 'Returns'].map(option =>
                <option key={option} value={option}>{option === 'All' ? 'All orders' : option}</option>)}
            </select>
          </div>
          <ReadState read={orders} noun="orders"/>
          {orders.rows?.map(item =>
            <button key={item.order_id} onClick={() => setSelected(item.order_id)}
              className="flex w-full flex-wrap items-center gap-3 border-t border-line py-5 text-left hover:text-brand">
              <Package className="hidden text-brand sm:block" size={22}/>
              <span className="min-w-0 grow font-bold">{orderName(item)}
                <small className="mt-1 block text-xs font-normal text-muted">
                  {item.reference} · {date.format(new Date(item.created_at))} · {money(item.total_khr)}
                </small>
              </span>
              <span className="rounded-full bg-brand/10 px-3 py-1.5 text-xs font-bold text-brand">{item.status}</span>
              <ChevronRight size={16}/>
            </button>)}
          {orders.rows?.length === 0 && <p className="py-6 text-sm text-muted">
            {page === 0 && view === 'All' ? 'No orders yet.' : 'No orders in this view.'}
          </p>}
          <Pages page={page} next={latest?.filtered_count > (page + 1) * 25} change={setPage}/>
        </section>
        <SavedItems/>
      </div>
      <Payments/>
      {notice && <Details title={notice.reference} busy={busy} close={() => setNotice(null)}>
        <p className="font-bold">Order total · {money(notice.total_khr)}</p>
        <Delivery id={notice.order_id} busy={busy} setBusy={setBusy}/>
      </Details>}
      {order && <OrderDetails order={order} close={() => setSelected(null)}/>}
    </>
  )
}
