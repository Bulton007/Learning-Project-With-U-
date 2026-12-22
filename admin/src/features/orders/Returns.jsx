import { useState } from 'react'
import { Details, Pages, ReadState, Refresh, useRead } from '../../../../shared/dashboard/reads'
import { money } from '../../../../shared/dashboard/money'
import { Field, WriteForm } from '../operations/forms'

const stages = { open: 'Open returns', requested: 'Awaiting receipt', received: 'Inspect stock',
  inspected: 'Refund due', refunded: 'Refund recorded', declined: 'Declined', all: 'All returns' }
const actions = {
  receive: ['Receive into hold', 'I received these units at the listed warehouse.'],
  decline: ['Decline request', 'Share my reason with the buyer.'],
  restock: ['Return to sale', 'I inspected these units and they are fit for sale.'],
  quarantine: ['Keep on hold', 'I inspected these units and they must stay off sale.'],
  refund: ['Record external refund', 'I already paid the customer outside ByteBay.'],
}

function Review({ base, seller, row, close, done }) {
  const [action, choose] = useState('')
  const options = {
    requested: seller.canManage ? ['receive', 'decline'] : ['receive'],
    received: seller.canManage ? ['restock', 'quarantine'] : [],
    inspected: seller.canManage ? ['refund'] : [],
  }[row.state] || []
  const test = row.provider === 'sit'
  const label = key => test && key === 'refund' ? 'Record test refund' : actions[key][0]
  const info = <div className="grid gap-2 text-sm">
    <strong className="text-brand">{stages[row.state]} · {money(row.amount_khr)}</strong>
    <p>{row.quantity} × {row.description}</p>
    <p className="text-muted">{row.sku} · {row.warehouse} · {row.method === 'khqr' ? 'KHQR' : 'Cash'}</p>
    {row.provider === 'sit' && <strong className="text-alert">Test order. No real payout is due.</strong>}
    <p className="break-words">Buyer · {row.reason}</p>
    {row.decision && <p>Reply · {row.decision}</p>}
    {row.inspection && <p>{row.inspection === 'restock' ? 'Restocked' : 'Kept on hold'}</p>}
    {row.receipt && <p>Refund reference · {row.receipt}</p>}
  </div>
  if (!action) return <Details title={row.reference} close={close}>
    {info}
    {!seller.canManage && ['received', 'inspected'].includes(row.state) && <p>A manager handles the next step.</p>}
    <div className="mt-5 flex flex-wrap gap-3">
      {options.map(key => <button key={key} className="dash-action" onClick={() => choose(key)}>{label(key)}</button>)}
    </div>
  </Details>
  const refund = action === 'refund'
  return <WriteForm base={base} path={'orders/' + row.order_id + '/returns/' + row.return_id}
    title={row.reference} submit={label(action)} close={close} done={done} build={input => {
      if (!input.note.trim()) throw new Error('Enter a note or reference.')
      if (refund && input.amount.trim() !== String(row.amount_khr)) throw new Error('Enter the exact item refund amount.')
      return { action, note: input.note.trim(), amountKhr: refund ? Number(row.amount_khr) : null }
    }}>
    {info}
    {refund && <>
      {!test && <p className="text-sm text-alert">This records a completed payout. ByteBay won’t transfer money. Delivery is excluded.</p>}
      <Field label={test ? 'Test amount (KHR)' : 'Amount already paid (KHR)'} name="amount" inputMode="numeric" maxLength={16}/>
    </>}
    <Field label={refund ? 'Unique payout reference' : action === 'decline' ? 'Reason visible to buyer' : 'Internal note'}
      name="note" maxLength={refund ? 100 : 200}/>
    <label className="flex items-center gap-2 text-sm">
      <input required type="checkbox" className="size-4 shrink-0 accent-brand"/>{test && refund ? 'I confirm this is a simulation.' : actions[action][1]}
    </label>
  </WriteForm>
}

export default function Returns({ base, seller, back }) {
  const [state, filter] = useState('open')
  const [search, find] = useState('')
  const [page, setPage] = useState(0)
  const [selected, select] = useState(null)
  const [notice, report] = useState('')
  const read = useRead(base + 'returns?' + new URLSearchParams({ state, search: search.trim(), offset: page * 20 }), search ? 240 : 0)
  return <section className="mt-6">
    <div className="op-heading mb-4">
      <h2 className="text-2xl">Item returns</h2>
      <button className="dash-action" onClick={back}>Back to orders</button><Refresh time={read.time}/>
    </div>
    <div className="rounded-3xl border border-line bg-panel p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap gap-3">
        <input className="dash-select min-w-0 grow" placeholder="Order or SKU" aria-label="Search returns" maxLength={100}
          value={search} onChange={e => { find(e.target.value); setPage(0) }}/>
        <select className="dash-select" aria-label="Return status" value={state} onChange={e => { filter(e.target.value); setPage(0) }}>
          {Object.entries(stages).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </div>
      {notice && <p className="op-feedback" role="status">{notice}</p>}
      <ReadState read={read} noun="returns"/>
      {read.rows?.length === 0 && <p>No returns in this view.</p>}
      {read.rows?.map(row => <button className="op-row w-full text-left hover:text-brand" key={row.return_id}
        onClick={() => { report(''); select(row) }}>
        <span className="grow"><b>{row.quantity} × {row.description}</b>
          <small className="block text-muted">{row.reference} · {row.sku} · {row.warehouse} · {new Date(row.created_at).toLocaleDateString()}</small>
        </span>
        <span className="rounded-full bg-brand/10 px-3 py-1.5 text-xs font-bold text-brand">{stages[row.state]}</span>
        <b>{money(row.amount_khr)}</b>
      </button>)}
      <Pages page={page} next={read.rows?.[0]?.filtered_count > (page + 1) * 20} change={setPage}/>
    </div>
    {selected && <Review base={base} seller={seller} row={selected} close={() => select(null)}
      done={() => { report(selected.reference + ' · Return updated'); select(null); read.retry?.() }}/>}
  </section>
}
