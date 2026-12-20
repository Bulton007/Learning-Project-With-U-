import { useRef, useState } from 'react'
import { ArrowUpRight, Box, ChevronRight, Cpu, Heart, Package, Truck, X } from 'lucide-react'
import { orders } from '../orders/sample'
import { selectOrders, stages } from '../orders/tracking'
import { build } from '../builds/sample'
import { saved } from '../saved/sample'
import { money } from '../../shared/money'

function OrderDetails({ order, close }) {
  const step = stages.indexOf(order.status)
  return (
    <div className="p-6">
      <div className="flex items-center justify-between">
        <h2 id="order-title" className="text-2xl">Order {order.id}</h2>
        <button aria-label="Close" onClick={close} className="rounded-full bg-surface p-2"><X size={20}/></button>
      </div>
      <p className="mt-5 font-semibold">{order.product}</p>
      <p className="text-sm text-muted">{order.spec} · {money(order.amount)}</p>
      <ol className="mt-6 space-y-4">
        {stages.map((label, i) => (
          <li key={label} aria-current={step === i ? 'step' : undefined}
            className={'flex items-center gap-3 ' + (i <= step ? 'text-brand' : 'text-muted')}>
            <span className="grid size-8 place-items-center rounded-full bg-current/10">{i + 1}</span>
            {label}{step === i && <small className="ml-auto">Current status</small>}
          </li>
        ))}
      </ol>
    </div>
  )
}

export default function Dashboard() {
  const [view, setView] = useState('All')
  const [order, setOrder] = useState(null)
  const modal = useRef(null)
  const active = selectOrders(orders, 'Active')
  function inspect(item) {
    setOrder(item)
    modal.current.showModal()
  }

  return (
    <>
      <h1 className="mt-9 text-3xl sm:text-4xl">My dashboard</h1>
      <p className="mt-2 text-muted">Track orders and revisit your saved gear.</p>
      {active.length > 0 && (
        <section className="relative isolate mt-7 overflow-hidden rounded-3xl bg-linear-to-br from-indigo-950 via-violet-900 to-fuchsia-800 p-7 text-white sm:p-10">
          <div aria-hidden="true" className="absolute -right-10 -bottom-12 -z-10 rotate-12 text-white/15 sm:right-14">
            <Box size={290} strokeWidth={0.7}/>
          </div>
          <div className="flex items-center gap-2 text-sm font-medium text-violet-100">
            <Truck size={19}/> {active[0].status} · {active[0].id}
          </div>
          <h2 className="mt-4 text-3xl sm:text-4xl">{active[0].product}</h2>
          <p className="mt-2 text-violet-100">{active[0].spec}</p>
          <button onClick={() => inspect(active[0])}
            className="mt-6 flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-violet-950">
            Track order <ArrowUpRight size={17}/>
          </button>
        </section>
      )}
      <div className="mt-6 grid items-start gap-5 lg:grid-cols-[2fr_1fr]">
        <section className="rounded-3xl border border-line bg-panel p-5 sm:p-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl">Recent orders</h2>
            <div className="flex rounded-full bg-surface p-1">
              {['All', 'Active', 'Delivered'].map(label => (
                <button key={label} aria-pressed={view === label} onClick={() => setView(label)}
                  className="rounded-full px-3 py-2 text-xs font-semibold text-muted aria-pressed:bg-brand/15 aria-pressed:text-brand">
                  {label}
                </button>
              ))}
            </div>
          </div>
          {selectOrders(orders, view).map(item => (
            <button key={item.id} onClick={() => inspect(item)}
              className="flex w-full flex-wrap items-center gap-3 border-t border-line py-5 text-left hover:text-brand">
              <Package className="hidden text-brand sm:block" size={22}/>
              <span className="grow font-semibold">{item.product}
                <small className="block text-sm font-normal text-muted">{item.id} · {money(item.amount)}</small>
              </span>
              <span className="rounded-full bg-brand/10 px-3 py-1.5 text-xs font-semibold text-brand">{item.status}</span>
              <ChevronRight size={16}/>
            </button>
          ))}
          {!selectOrders(orders, view).length && <p className="text-muted">No orders in this view.</p>}
        </section>
        <aside className="grid gap-5">
          <section className="rounded-3xl border border-line bg-panel p-6">
            <h2 className="flex items-center gap-2 text-xl"><Cpu className="text-brand" size={21}/>Saved build</h2>
            <details className="mt-4">
              <summary className="font-semibold">{build.name}</summary>
              <ul className="mt-3 grid gap-1 text-sm text-muted">{build.parts.map(part => <li key={part}>{part}</li>)}</ul>
            </details>
          </section>
          <section className="rounded-3xl border border-line bg-panel p-6">
            <h2 className="flex items-center gap-2 text-xl"><Heart className="text-brand" size={21}/>Saved items</h2>
            {saved.map(item => (
              <div key={item.name} className="mt-4 flex flex-wrap justify-between gap-1 text-sm">
                <b>{item.name}</b><span className="text-muted">{money(item.price)}</span>
              </div>
            ))}
          </section>
        </aside>
      </div>
      <dialog ref={modal} aria-labelledby="order-title"
        className="m-auto w-[min(92vw,430px)] rounded-3xl border border-line bg-panel/95 text-ink shadow-xl backdrop:bg-black/45 backdrop:backdrop-blur-md">
        {order && <OrderDetails order={order} close={() => modal.current.close()} />}
      </dialog>
    </>
  )
}
