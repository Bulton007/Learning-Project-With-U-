import { useState } from 'react'
import { Armchair, Cable, Cpu, Heart, Laptop, LayoutGrid, Minus, Monitor, Mouse, Plus, ShoppingBag } from 'lucide-react'
import { ReadState, useRead } from '../../../../shared/dashboard/reads'
import { money } from '../../../../shared/dashboard/money'

export const categories = {
  '': ['All products', LayoutGrid], laptop: ['Laptops', Laptop], desktop: ['Desktops', Monitor],
  component: ['Components', Cpu], accessory: ['Accessories', Mouse], furniture: ['Furniture', Armchair],
}

export function ProductImage({ item }) {
  const [failed, setFailed] = useState(null)
  const Shape = categories[item.category]?.[1] ?? Cable
  return <span className="product-image" data-kind={item.category} aria-hidden="true">
    {item.image_url && failed !== item.image_url
      ? <img src={item.image_url} alt="" loading="lazy" referrerPolicy="no-referrer"
          onError={() => setFailed(item.image_url)}/>
      : <Shape strokeWidth={1.25}/>}
  </span>
}

export function Stock({ item }) {
  const quantity = Number(item.available)
  return <span className={'stock-label ' + (quantity ? 'text-good' : 'text-alert')}>
    {item.active === false ? 'Listing inactive' : quantity ? quantity + ' in stock' : 'Out of stock'}
  </span>
}

export function Stepper({ item, value, maximum, change, disabled }) {
  return <div className="stepper">
    <button aria-label={'Decrease ' + item.name} disabled={disabled || value <= 1}
      onClick={() => change(value - 1)}><Minus size={15}/></button>
    <span>{value}</span>
    <button aria-label={'Increase ' + item.name} disabled={disabled || value >= maximum}
      onClick={() => change(value + 1)}><Plus size={15}/></button>
  </div>
}

function Save({ item, actions }) {
  const saved = actions.wishlist.some(row => row.sku_id === item.sku_id)
  return <button className="shop-icon save" aria-pressed={saved} disabled={actions.disabled}
    aria-label={(saved ? 'Unsave ' : 'Save ') + item.name} onClick={() => actions.save(item, !saved)}>
    <Heart size={18} fill={saved ? 'currentColor' : 'none'}/>
  </button>
}

export function Add({ item, actions, detail = false }) {
  const [units, setUnits] = useState(1)
  const previous = actions.cart.find(row => row.sku_id === item.sku_id)?.quantity ?? 0
  const available = Math.min(Number(item.available), 2147483647)
  const maximum = available - previous
  const quantity = Math.max(1, Math.min(units, maximum))
  if (!available) return null
  if (maximum <= 0) return <button className="shop-cta" onClick={actions.bag}>View cart</button>
  return <div className="flex flex-wrap items-center gap-2">
    {detail && <Stepper item={item} value={quantity} maximum={maximum} change={setUnits} disabled={actions.disabled}/>}
    <button className="shop-cta grow" disabled={actions.disabled}
      onClick={() => actions.add(item, previous + quantity)}>
      <ShoppingBag size={16}/>{previous ? 'Add more' : 'Add to cart'}
    </button>
  </div>
}

export function ProductCard({ item, actions }) {
  return <article className="product-card">
    <Save item={item} actions={actions}/>
    <button className="product-open" aria-label={'View ' + item.name + ' · ' + item.sku}
      onClick={() => actions.view(item)}>
      <ProductImage item={item}/>
      <span className="product-meta">{item.brand || item.category} · {item.sku}</span>
      <strong>{item.name}</strong>
      <span className="text-muted text-xs">{item.seller}</span>
    </button>
    <div className="card-bottom">
      <Stock item={item}/>
      <b>{money(BigInt(item.price_khr))}</b>
      {Number(item.available) ? <Add item={item} actions={actions}/>
        : <button className="shop-cta sold" onClick={() => actions.view(item)}>View details</button>}
    </div>
  </article>
}

export function ProductDetail({ id, actions }) {
  const read = useRead('catalog/' + id)
  if (!read.rows) return <ReadState read={read} noun="product"/>
  const [item] = read.rows
  if (!item) return <p>This listing is no longer available.</p>
  return <div className="product-detail">
    <div className="relative"><ProductImage item={item}/><Save item={item} actions={actions}/></div>
    <div className="grid gap-4 content-start">
      <div><span className="product-meta">{item.brand || item.category} · {item.sku}</span>
        <h3 className="text-2xl font-bold tracking-tight">{item.name}</h3>
        <p className="text-muted text-sm">Sold by {item.seller}</p>
      </div>
      <div><b className="block text-xl">{money(BigInt(item.price_khr))}</b><Stock item={item}/></div>
      <Add item={item} actions={actions} detail/>
      <dl className="specs">
        <div><dt>Category</dt><dd>{categories[item.category]?.[0]}</dd></div>
        <div><dt>Warranty</dt><dd>{item.warranty_months ? item.warranty_months + ' months' : 'None listed'}</dd></div>
        {Object.entries(item.specs || {}).map(([key, value]) =>
          <div key={key}><dt>{key}</dt><dd>{String(value)}</dd></div>)}
      </dl>
    </div>
  </div>
}
