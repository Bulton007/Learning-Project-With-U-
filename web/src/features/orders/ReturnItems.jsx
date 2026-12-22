import { useState } from 'react'
import { money } from '../../../../shared/dashboard/money'
import { ReadState, useRead } from '../../../../shared/dashboard/reads'
import { submit } from '../checkout/client'

const states = { requested: 'Awaiting seller review', received: 'Received for inspection',
  inspected: 'Inspected · refund pending', refunded: 'Refund recorded', declined: 'Declined' }

function Request({ line, busy, save, close }) {
  const [quantity, change] = useState('1')
  const [reason, describe] = useState('')
  const count = Number(quantity)
  const valid = Number.isInteger(count) && count > 0 && count <= line.eligible
  return <form className="mt-3 grid gap-3" onSubmit={event => {
    event.preventDefault()
    if (valid && reason.trim()) save({ lineId: line.line_id, quantity: count, revision: line.revision, reason: reason.trim() })
  }}>
    <label className="grid gap-1">Quantity · {line.eligible} eligible
      <input type="number" required min="1" max={line.eligible} className="dash-select"
        value={quantity} onChange={e => change(e.target.value)}/>
    </label>
    <label className="grid gap-1">Reason for return
      <textarea required maxLength={200} value={reason} onChange={e => describe(e.target.value)}
        className="rounded-xl border border-line bg-panel p-3" placeholder="What went wrong?"/>
    </label>
    {valid && <p>Estimated refund · <b>{money(BigInt(line.unit_price_khr) * BigInt(count))}</b></p>}
    <p className="text-xs text-muted">Delivery is excluded. Wait for the seller’s instructions before sending anything back.</p>
    <div className="flex flex-wrap gap-2">
      <button className="dash-action" disabled={busy || !valid || !reason.trim()}>Submit return</button>
      <button type="button" className="dash-action" onClick={close} disabled={busy}>Cancel</button>
    </div>
  </form>
}

export default function ReturnItems({ id, busy, setBusy }) {
  const path = 'orders/' + id + '/returns'
  const read = useRead(path)
  const [selected, select] = useState(null)
  const [notice, report] = useState('')
  async function save(data) {
    if (busy) return
    setBusy(true)
    try {
      const result = await submit(path, data)
      if (result.applied !== 1) throw new Error()
      report('Request sent. Check here for updates.')
    } catch (err) {
      report(err.status === 409 ? 'The available quantity changed. Review the latest details.'
        : 'Couldn’t confirm your request. Check the history before trying again.')
    } finally {
      select(null)
      setBusy(false)
      read.retry()
    }
  }
  if (!read.rows) return <ReadState read={read} noun="return options"/>
  if (!read.rows.length) return null
  return <section className="mt-3 grid gap-2">
    <h3 className="font-bold">Item returns</h3>
    {notice && <p role="status">{notice}</p>}
    {read.rows.map(line => <div key={line.line_id} className="rounded-xl border border-line p-3">
      <b>{line.description}</b>
      <p className="text-xs text-muted">{line.seller} · {line.sku}</p>
      {line.claims.map(claim => <div key={claim.return_id} className="mt-3 border-l-2 border-brand pl-3">
        <b>{states[claim.state]}</b> · Qty {claim.quantity} · {money(claim.amount_khr)}
        <p className="break-words text-xs">{claim.reason}</p>
        {claim.decision && <p className="break-words">Seller reply · {claim.decision}</p>}
      </div>)}
      {line.eligible > 0 && (selected === line.line_id
        ? <Request key={line.revision} line={line} busy={busy} save={save} close={() => select(null)}/>
        : <button type="button" className="mt-3 font-bold text-brand" disabled={busy}
            onClick={() => { report(''); select(line.line_id) }}>Return item</button>)}
    </div>)}
  </section>
}
