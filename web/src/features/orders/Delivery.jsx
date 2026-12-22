import ReturnItems from './ReturnItems'
import DeliveryWindow, { WindowStatus } from '../../../../shared/dashboard/DeliveryWindow'
import { canSchedule } from '../../../../shared/dashboard/deliveryWindows'
import { BakongPayment } from '../../../../shared/dashboard/Payments'
import { money } from '../../../../shared/dashboard/money'
import { useContext, useState } from 'react'
import { ReadState, Session, useRead } from '../../../../shared/dashboard/reads'
import { submit } from '../checkout/client'

export default function Delivery({ id, busy, setBusy }) {
  const { check } = useContext(Session)
  const read = useRead('orders/' + id + '/delivery')
  const [editing, edit] = useState(null)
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

  function refresh() {
    edit(null)
    setMessage('')
    read.retry()
  }
  const voided = cancelled || info.payment_status === 'voided'
  return <section className="mt-5 grid gap-2 border-t border-line pt-4 text-sm">
    <h3 className="font-bold">Delivery details</h3>
    <p>{info.recipient} · {info.phone}<br/>{info.address}, {info.city}</p>
    {info.method === 'khqr' ? <BakongPayment orderId={id} onChange={info.payment_status === 'pending' ? read.retry : undefined}/> :
    <strong className="text-brand" role="status">Cash on delivery · {voided ? 'Voided' : info.payment_status}</strong>}
    {!voided && info.shipments?.map(shipment => <div key={shipment.seller_id} className="rounded-xl bg-surface p-3">
      <div className="flex flex-wrap justify-between gap-2">
        <strong>{shipment.seller}</strong><span>{shipment.stage}</span>
      </div>
      <p className="text-xs text-muted">{money(shipment.total_khr)}
        {shipment.tracking && ' · Tracking ' + shipment.tracking}</p>
      <WindowStatus shipment={shipment}/>
      {canSchedule(shipment) && (editing === shipment.seller_id ?
        <DeliveryWindow key={shipment.schedule_version} shipment={shipment}
          path={'orders/' + id + '/shipments/' + shipment.seller_id + '/window'}
          busy={busy} setBusy={setBusy} back={() => edit(null)} saved={refresh} reload={refresh}/> :
        <button type="button" className="mt-3 text-sm font-bold text-brand" disabled={busy}
          onClick={() => { setConfirm(false); edit(shipment.seller_id) }}>
          {shipment.requested_day || shipment.confirmed_day ? 'Request another time' : 'Request delivery time'}
        </button>)}
    </div>)}
    {!voided && info.shipments?.some(s => ['Collected', 'Delivered (QR)'].includes(s.stage)) &&
      <ReturnItems id={id} busy={busy} setBusy={setBusy}/>}
    {message && <p role="alert" className="text-alert">{message}</p>}
    {info.can_cancel && !editing && !voided && (confirm ? <>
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
