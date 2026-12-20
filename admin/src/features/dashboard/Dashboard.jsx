import { useState } from 'react'
import { Boxes, CircleAlert, PackageOpen, Search, Truck } from 'lucide-react'
import { filterInventory } from '../inventory/stock'
import { inventory } from '../inventory/sample'

const sum = field => inventory.reduce((count, row) => count + row[field], 0)
const stats = [
  ['All', 'Available units', sum('available'), Boxes],
  ['Low stock', 'Low stock SKUs', filterInventory(inventory, 'Low stock', '').length, CircleAlert],
  ['Out of stock', 'Sold out SKUs', filterInventory(inventory, 'Out of stock', '').length, PackageOpen],
  ['Incoming', 'Incoming units', sum('incoming'), Truck],
]
const columns = [
  ['onHand', 'On hand'], ['reserved', 'Reserved'], ['held', 'Held'],
  ['available', 'Available'], ['incoming', 'Incoming'],
]

export default function Dashboard() {
  const [view, setView] = useState('All')
  const [query, setQuery] = useState('')
  const rows = filterInventory(inventory, view, query)

  return (
    <>
      <p className="mt-9 text-xs font-bold uppercase tracking-widest text-brand">Operations</p>
      <h1 className="mt-2 text-3xl sm:text-4xl">Inventory dashboard</h1>
      <div className="my-7 grid grid-cols-2 gap-3 md:grid-cols-4">
        {stats.map(([filter, label, value, Icon]) => (
          <button key={filter} aria-pressed={view === filter} onClick={() => setView(filter)}
            className="rounded-2xl border border-line bg-panel p-4 text-left hover:border-brand aria-pressed:border-brand aria-pressed:bg-brand/10 sm:p-6">
            <span className="flex items-center justify-between gap-2 text-sm text-muted">
              {label}<Icon size={20} className="shrink-0 text-brand" />
            </span>
            <strong className="mt-3 block text-3xl">{value}</strong>
          </button>
        ))}
      </div>
      <section className="rounded-3xl border border-line bg-panel p-4 sm:p-7">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <h2 aria-live="polite" className="text-xl">{view === 'All' ? 'All stock' : view} · {rows.length} {rows.length === 1 ? 'SKU' : 'SKUs'}</h2>
          <label className="flex w-full items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm focus-within:border-brand md:w-80">
            <Search size={18} className="text-muted"/>
            <input type="search" aria-label="Search product or SKU" placeholder="Search product or SKU"
              value={query} onChange={e => setQuery(e.target.value)} className="w-full py-3 outline-none!"/>
          </label>
        </div>
        <ul>
          {rows.map(row => (
            <li key={row.sku} className="grid grid-cols-2 items-center gap-4 border-t border-line py-5 md:grid-cols-[1.6fr_4fr_1fr]">
              <div><b>{row.name}</b><small className="block text-muted">{row.sku}</small></div>
              <dl className="col-span-2 row-start-2 grid grid-cols-5 gap-1 md:col-span-1 md:row-start-auto">
                {columns.map(([field, label]) => (
                  <div key={field} className="text-center">
                    <dt className="text-[10px] text-muted sm:text-xs">{label}</dt>
                    <dd className={field === 'available' ? 'font-bold text-brand' : ''}>{row[field]}</dd>
                  </div>
                ))}
              </dl>
              <span className={'justify-self-end rounded-full bg-current/10 px-3 py-1.5 text-xs font-semibold ' +
                (row.status === 'In stock' ? 'text-good' : 'text-alert')}>{row.status}</span>
            </li>
          ))}
        </ul>
        {!rows.length && <p className="my-10 text-center text-muted">No products match these filters.</p>}
        <button className="mt-2 text-sm font-semibold text-brand" onClick={() => { setView('All'); setQuery('') }}>
          Clear filters
        </button>
      </section>
      <p className="mt-4 text-sm text-muted">Available units exclude reservations and holds. Incoming units count after receipt.</p>
    </>
  )
}
