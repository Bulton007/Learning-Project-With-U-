import { Heart, ShoppingBag, Trash2 } from 'lucide-react'
import { money } from '../../../../shared/dashboard/money'
import { ProductImage, Stock, Stepper, Add } from '../catalog/Product'
import { canFulfill, subtotal } from './shopping'

export default function ShoppingList({ list, actions, close }) {
  const items = actions[list]
  const cart = list === 'cart'
  const Icon = cart ? ShoppingBag : Heart
  if (!actions.ready) return actions.error ? null : <p role="status">Loading items…</p>
  return <>
    {!items.length && <div className="shop-empty">
      <Icon/><p>{cart ? 'Your cart is empty.' : 'Your wishlist is empty.'}</p>
    </div>}
    {items.map((item, i) => {
      const available = Number(item.available)
      const valid = canFulfill(item)
      return <div key={item.sku_id}>
        {items[i - 1]?.seller_id !== item.seller_id && <h3 className="mt-5 text-lg font-bold">{item.seller}</h3>}
        <div className="shop-line">
          <button className="line-product" disabled={!item.active} onClick={() => actions.view(item)}>
            <ProductImage item={item}/>
            <span><strong className="block">{item.name}</strong>
              <span className="text-muted text-xs">{item.sku} · {money(BigInt(item.price_khr))}</span>
              <Stock item={item}/>
            </span>
          </button>
          <button className="shop-icon" aria-label={'Remove ' + item.name} disabled={actions.disabled}
            onClick={() => actions.change(list, item, 0)}><Trash2 size={16}/></button>
          <div className="col-span-2 flex flex-wrap items-center justify-between gap-2">
            {!cart ? <Add item={item} actions={actions}/> : valid ? <>
              <Stepper value={item.quantity} item={item} maximum={Math.min(available, 2147483647)}
                disabled={actions.disabled} change={qty => actions.change(list, item, qty)}/>
              <strong>{money(BigInt(item.line_khr))}</strong>
            </> : <>
              <span className="text-alert">{item.quantity} requested · Excluded from subtotal</span>
              {available > 0 && <button className="dash-action" disabled={actions.disabled}
                onClick={() => actions.change(list, item, available)}>Reduce to {available}</button>}
            </>}
          </div>
        </div>
      </div>
    })}
    {cart && items.length > 0 && <>
      <div className="mt-5 flex flex-wrap justify-between gap-2 text-lg font-extrabold" aria-live="polite">
        <span>Subtotal</span><span>{money(subtotal(items))}</span>
      </div>
      <p className="mt-1 text-xs text-muted">Items in your cart are not reserved. Prices and availability may change.</p>
      <button className="shop-cta mt-5 w-full" disabled={actions.disabled || !items.every(canFulfill)}
        onClick={actions.checkout}>Checkout</button>
    </>}
    <button className="mt-4 w-full py-2 text-sm font-bold text-brand" onClick={close}>Continue shopping</button>
  </>
}
