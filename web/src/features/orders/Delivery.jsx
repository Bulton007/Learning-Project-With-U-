import { BakongPayment } from '../../../../shared/dashboard/Payments'
import { money } from '../../../../shared/dashboard/money'
import { useContext, useState } from 'react'
import { ReadState, Session, useRead } from '../../../../shared/dashboard/reads'
import { submit } from '../checkout/client'

export default function Delivery({ id, busy, setBusy }) {
  const { check } = useContext(Session)
  const read = useRead('orders/' + id + '/delivery')
  const [confirm, setConfirm] = useState(false)
  const [message, setMessage] = useState('')
  const [cancelled, setCancelled] = useState(false)
  if (!read.rows) return <ReadState read={read} noun="delivery details"/>
  const [info] = read.rows
  if (!info) return null

  async function cancel() {
    if (busy) return
    setBusy(true)
    try {
      const [updated] = await submit('orders/' + id + '/cancel')
      if (updated?.payment_status !== 'voided') throw new Error('Cancellation unconfirmed')
      setCancelled(true)
      setMessage('')
    } catch (err) {
      setMessage(err.status === 409 ? 'This order can no longer be cancelled.'
        : 'Couldn’t confirm cancellation. Check your latest order status.')
    } finally {
      setConfirm(false)
      await check()
      setBusy(false)
    }
  }

  const voided = cancelled || info.payment_status === 'voided'
  return <section className="mt-5 grid gap-2 border-t border-line pt-4 text-sm">
    <h3 className="font-bold">Delivery details</h3>
    <p>{info.recipient} · {info.phone}<br/>{info.address}, {info.city}</p>
    {info.method === 'khqr' ? <BakongPayment orderId={id}/> :
    <strong className="text-brand" role="status">Cash on delivery · {voided ? 'Voided' : info.payment_status}</strong>}
    {!voided && info.shipments?.map((shipment, i) => <div key={i} className="rounded-xl bg-surface p-3">
      <div className="flex flex-wrap justify-between gap-2">
        <strong>{shipment.seller}</strong><span>{shipment.stage}</span>
      </div>
      <p className="text-xs text-muted">{money(shipment.total_khr)}
        {shipment.tracking && ' · Tracking ' + shipment.tracking}</p>
    </div>)}
    {message && <p role="alert" className="text-alert">{message}</p>}
    {info.can_cancel && !voided && (confirm ? <>
      <p>Cancel the entire order and release all reserved items?</p>
      <div className="flex flex-wrap gap-2">
        <button className="dash-action" disabled={busy} onClick={() => setConfirm(false)}>Keep order</button>
        <button className="dash-action" disabled={busy} onClick={cancel}>
          {busy ? 'Cancelling…' : 'Confirm cancellation'}
        </button>
      </div>
    </> : <button className="dash-action justify-center" disabled={busy}
      onClick={() => setConfirm(true)}>Cancel order</button>)}
  </section>
}
