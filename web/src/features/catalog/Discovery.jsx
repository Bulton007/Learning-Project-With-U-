import { useState } from 'react'
import { Search } from 'lucide-react'
import { ReadState, useRead } from '../../../../shared/dashboard/reads'
import { money } from '../../../../shared/dashboard/money'
import { categories, ProductImage } from './Product'
import { priceError } from './filters'

export function SearchPanel({ current, submit, view }) {
  const [text, setText] = useState(current)
  const search = text.trim()
  const read = useRead(search ? 'catalog?limit=4&search=' + encodeURIComponent(search) : null, 240)
  return <form className="shop-form" onSubmit={e => { e.preventDefault(); submit(search) }}>
    <input autoFocus type="search" aria-label="Search products" value={text} maxLength={100}
      placeholder="Product, SKU, brand or seller" onChange={e => setText(e.target.value)}/>
    {search && <div>
      <ReadState read={read} noun="matches"/>
      {read.rows?.length === 0 && <p className="text-muted">No matching products.</p>}
      {read.rows?.map(item => <button key={item.sku_id} type="button" className="line-product py-2"
        onClick={() => view(item)}>
        <ProductImage item={item}/>
        <span><strong className="block">{item.name}</strong>
          <span className="text-xs text-muted">{item.seller} · {money(BigInt(item.price_khr))}</span>
        </span>
      </button>)}
    </div>}
    <button className="shop-cta"><Search size={16}/>Search all products</button>
  </form>
}

export function Filters({ filters, options, apply, reset }) {
  const [draft, setDraft] = useState(filters)
  const field = key => ({ value: draft[key], onChange: e => setDraft({ ...draft, [key]: e.target.value }) })
  const brands = [...new Set(options.rows?.map(item => item.brand).filter(Boolean))].sort()
  const sellers = new Map(options.rows?.map(row => [row.seller_id, row.seller]))
  const error = priceError(draft)
  return <form className="shop-form" onSubmit={e => { e.preventDefault(); if (!error) apply(draft) }}>
    <label>Category<select {...field('category')}>
      {Object.entries(categories).map(([key, [name]]) => <option key={key} value={key}>{name}</option>)}
    </select></label>
    <ReadState read={options} noun="brands and sellers"/>
    <label>Brand<select {...field('brand')}>
      <option value="">All brands</option>
      {brands.map(name => <option key={name}>{name}</option>)}
    </select></label>
    <label>Seller<select {...field('sellerId')}>
      <option value="">All sellers</option>
      {[...sellers].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select></label>
    <div className="grid grid-cols-2 gap-3">
      <label>Min price (KHR)<input inputMode="numeric" maxLength={16} placeholder="0" {...field('minimum')}/></label>
      <label>Max price (KHR)<input inputMode="numeric" maxLength={16} placeholder="Any" {...field('maximum')}/></label>
    </div>
    {error && <p role="alert" className="text-alert">{error}</p>}
    <label className="flex gap-2"><input type="checkbox" checked={draft.inStock}
      onChange={e => setDraft({ ...draft, inStock: e.target.checked })}/>In stock only</label>
    <div className="flex gap-2">
      <button type="button" className="dash-action" onClick={reset}>Clear all</button>
      <button className="shop-cta grow" disabled={!!error}>Apply filters</button>
    </div>
  </form>
}
