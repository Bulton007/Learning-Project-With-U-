import { BakongPayment } from '../../../../shared/dashboard/Payments'
import { useContext, useRef, useState } from 'react'
import { Banknote, Check, CheckCircle2, ChevronRight, MapPin, QrCode, ShoppingBag } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { Details, Session } from '../../../../shared/dashboard/reads'
import { money } from '../../../../shared/dashboard/money'
import { deliveryError, destination, previewText, submit } from './client'
import './checkout.css'

function Loading({ label }) {
  return <div className="checkout-center" role="status">
    <span className="checkout-orbit"><ShoppingBag size={29}/></span>
    <strong>{label}</strong><div className="checkout-rail"/>
  </div>
}

function Shipping({ initial, next, back }) {
  const [error, setError] = useState('')
  function proceed(event) {
    event.preventDefault()
    const contact = destination(Object.fromEntries(new FormData(event.currentTarget)))
    const message = deliveryError(contact)
    if (message) return setError(message)
    next(contact)
  }
  return <form className="shop-form" onSubmit={proceed}>
    <label>Recipient name<input name="recipient" autoComplete="name" required maxLength={100} defaultValue={initial.recipient}/></label>
    <label>Phone number<input name="phone" type="tel" autoComplete="tel" required maxLength={24}
      placeholder="+855" defaultValue={initial.phone}/></label>
    <label>Delivery address<input name="address" autoComplete="street-address" maxLength={350} required
      placeholder="House, street, district" defaultValue={initial.address}/></label>
    <label>City or province<input name="city" autoComplete="address-level1" required maxLength={100} defaultValue={initial.city}/></label>
    {error && <p role="alert" className="text-alert">{error}</p>}
    <div className="flex gap-2">
      <button className="dash-action" type="button" onClick={back}>Cart</button>
      <button className="shop-cta grow">Review order <ChevronRight size={16}/></button>
    </div>
  </form>
}

function Review({ quote, contact, edit, place, method, choose }) {
  const [preview, setPreview] = useState(false)
  if (preview && !quote.khqr) return <div className="bb-pay">
    <span className="bb-tag">Payment preview</span>
    <h3>KHQR · Demo QR</h3>
    <div className="bb-code">
      <QRCodeSVG value={previewText(quote.total_khr)} size={226} marginSize={4} fgColor="#171329" title="Demo code without payment information"/>
    </div>
    <strong>{money(quote.total_khr)}</strong>
    <p>This demo code cannot accept payments.<br/>The order will use cash on delivery.</p>
    <button className="bb-verify" onClick={() => setPreview(false)}>Back to checkout</button>
  </div>
  const stores = new Set(quote.items.map(item => item.seller_id)).size
  return <section className="checkout-review">
    <div className="flex items-start gap-3">
      <MapPin className="text-brand shrink-0" size={18}/>
      <div className="grow">
        <strong>{contact.recipient}</strong> · {contact.phone}
        <p className="text-muted">{contact.address}, {contact.city}</p>
      </div>
      <button className="text-brand font-bold shrink-0" onClick={edit}>Edit</button>
    </div>
    <div className="checkout-lines">
      {quote.items.map(line => <div key={line.sku_id}>
        <div><b>{line.quantity} × {line.name}</b>
          <p className="text-xs text-muted">{line.seller} · {line.sku}</p></div>
        <strong>{money(line.line_khr)}</strong>
      </div>)}
    </div>
    <dl className="checkout-totals">
      <dt>Subtotal</dt><dd>{money(quote.subtotal_khr)}</dd>
      <dt>Delivery · {stores} {stores === 1 ? 'store' : 'stores'}</dt><dd>{money(quote.delivery_khr)}</dd>
      <dt>Total</dt><dd>{money(quote.total_khr)}</dd>
    </dl>
    <button className={method === 'cash_on_delivery' ? 'checkout-payment' : 'checkout-preview'}
      aria-pressed={method === 'cash_on_delivery'} onClick={() => choose('cash_on_delivery')}>
      <Banknote size={21}/>Cash on delivery{method === 'cash_on_delivery' && <Check className="ml-auto" size={17}/>}</button>
    {quote.khqr ? <button className={method === 'khqr' ? 'checkout-payment' : 'checkout-preview'}
      aria-pressed={method === 'khqr'} onClick={() => choose('khqr')}>
      <QrCode size={21}/>Bakong KHQR {quote.khqr === 'sit' && '· Test only'}
      {method === 'khqr' && <Check className="ml-auto" size={17}/>}</button> : <>
    <button className="checkout-preview" onClick={() => setPreview(true)}>
      <QrCode size={18}/>Preview KHQR <small>Demo only</small>
    </button>
    </>}
    <p className="text-xs text-muted">Review by {new Date(quote.expires_at).toLocaleTimeString([], {
      hour: '2-digit', minute: '2-digit',
    })}. We’ll check the stock and total again when you place the order.</p>
    <button className="shop-cta w-full" onClick={place}>{method === 'khqr' ? 'Place order and show QR' : 'Place order'} · {money(quote.total_khr)}</button>
  </section>
}

const titles = { pricing: 'Checkout', shipping: 'Delivery details', review: 'Review order',
  placing: 'Placing order', receipt: 'Order placed', conflict: 'Review your cart',
  failed: 'Checkout unavailable', uncertain: 'Check order status' }

export function useCheckout({ bag, dashboard, refresh }) {
  const { profile, check } = useContext(Session)
  const [phase, setPhase] = useState('')
  const [method, choose] = useState('cash_on_delivery')
  const [quote, setQuote] = useState(null)
  const [contact, setContact] = useState(null)
  const [receipt, setReceipt] = useState(null)
  const pending = useRef(false)
  const busy = phase === 'pricing' || phase === 'placing'
  function close() {
    if (pending.current) return
    setPhase('')
    setContact(null)
    setQuote(null)
    setReceipt(null)
  }
  function back() { close(); bag() }

  async function request(placing) {
    if (pending.current) return
    pending.current = true
    setPhase(placing ? 'placing' : 'pricing')
    try {
      if (placing) {
        const order = await submit('checkout', { ...contact, quoteId: quote.quote_id, method })
        if (!order.order_id || !order.reference) throw new Error('Receipt unavailable')
        setReceipt(order)
        setPhase('receipt')
        refresh()
      } else {
        const pricing = await submit('checkout/quote')
        if (!pricing.quote_id || !pricing.items?.length) throw new Error('Quote unavailable')
        choose('cash_on_delivery')
        setQuote(pricing)
        setContact({ recipient: profile.displayName })
        setPhase('shipping')
      }
    } catch (err) {
      if (err.status === 401) check()
      if (err.status === 409) {
        setPhase('conflict')
        refresh()
      } else {
        setPhase(placing && err.status !== 400 ? 'uncertain' : 'failed')
      }
    } finally {
      pending.current = false
    }
  }

  const dialog = phase && <Details key={phase} title={titles[phase]} close={close} busy={busy}>
    {busy && <Loading label={phase === 'pricing' ? 'Checking stock and prices…' : 'Reserving your items…'}/>}
    {phase === 'shipping' && <Shipping initial={contact} back={back}
      next={value => { setContact(value); setPhase('review') }}/>}
    {phase === 'review' && <Review method={method} choose={choose} quote={quote} contact={contact} edit={() => setPhase('shipping')} place={() => request(true)}/>}
    {phase === 'receipt' && <div className="checkout-center checkout-receipt">
      {receipt.method === 'khqr' ? <BakongPayment orderId={receipt.order_id}
        initial={{ ...receipt, status: receipt.payment_status, amount_khr: receipt.total_khr, provider: quote.khqr }}/> : <>
      <span className="checkout-success"><CheckCircle2 size={38}/></span>
      <strong>{receipt.reference}</strong>
      {receipt.payment_status === 'voided' ? <p>This order was cancelled.</p> : <>
        <p>Your items are reserved.</p>
        <p>Pay <b>{money(receipt.total_khr)}</b> in cash on delivery.</p>
      </>}
      </>}
      <button className={receipt.method === 'khqr' ? 'dash-action justify-center w-full' : 'shop-cta w-full'} onClick={dashboard}>View my orders</button>
      <button className="font-bold text-brand" onClick={close}>Continue shopping</button>
    </div>}
    {phase === 'uncertain' && <div className="grid gap-4" role="alert">
      <p>We couldn’t confirm whether your order went through. Check your orders or retry this same request.</p>
      <button className="shop-cta" onClick={dashboard}>View my orders</button>
      <button className="dash-action justify-center" onClick={() => request(true)}>Retry same order</button>
    </div>}
    {['conflict', 'failed'].includes(phase) && <div className="grid gap-4" role="alert">
      <p>{phase === 'conflict'
        ? 'The review expired, your cart changed or some items can’t be fulfilled. Check your cart and prices before trying again.'
        : 'We couldn’t start checkout. Check the delivery details and try again.'}</p>
      <button className="shop-cta" onClick={back}>Return to cart</button>
    </div>}
  </Details>
  return { dialog, start: () => request(false) }
}
