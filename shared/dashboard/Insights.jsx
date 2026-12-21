import { useId, useState } from 'react'
import { ChartNoAxesCombined } from 'lucide-react'
import { ReadState, useRead } from './reads'
import { money } from './money'
import './insights.css'

const day = key => new Date(key + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const count = value => value.toLocaleString('en-US')
const sum = (rows, field) => rows.reduce((total, row) => total + BigInt(row[field]), 0n)

function Ring({ data, title, unit }) {
  const total = data.reduce((n, [,value]) => n + value, 0n)
  let end = 0
  const stops = data.map(([,value],i) => {
    const start = end
    end += total ? 100 * Number(value) / Number(total) : 0
    return 'var(--chart-' + i + ') ' + start + '% ' + end + '%'
  })
  return <div className="ins-ring">
    <h3>{title}</h3>
    <div className="ins-wheel" style={{background: total ? 'conic-gradient(' + stops.join(',') + ')' : 'var(--line)'}}>
      <div><b>{count(total)}</b>{unit}</div>
    </div>
    <dl>{data.map(([name,value],i) => <div key={name}>
      <dt><i style={{background:'var(--chart-' + i + ')'}}/>{name}</dt><dd>{count(value)}</dd>
    </div>)}</dl>
  </div>
}

function Chart({ rows, positions }) {
  const id = useId()
  const [index, select] = useState(rows.length - 1)
  const focus = rows[index]
  const fields = positions ? ['received','dispatched'] : ['paid_khr']
  const max = Math.max(1,...rows.flatMap(row => fields.map(key => Number(row[key]))))
  const x = i => (i + .5) * 600 / rows.length
  const height = n => Number(n) * 112 / max
  const points = positions ? '' : rows.map((r,i) => x(i) + ',' + (120-height(r.paid_khr))).join(' ')
  const text = r => positions ? count(BigInt(r.received)) + ' received · ' + count(BigInt(r.dispatched)) + ' dispatched' : money(r.paid_khr)
  const total = positions ? sum(positions,'positions') : 0n
  const low = positions ? sum(positions,'low_stock') : 0n
  const out = positions ? sum(positions,'out_of_stock') : 0n
  return <div className="ins-grid">
    <div className="min-w-0">
      <div className="ins-total">{positions ? <>
        <span><i/>{count(sum(rows,'received'))} received</span>
        <span><i/>{count(sum(rows,'dispatched'))} dispatched</span>
      </> : money(sum(rows,'paid_khr'))}</div>
      <div className="ins-plot">
        <svg aria-hidden="true" viewBox="0 0 600 126" preserveAspectRatio="none">
          <defs><linearGradient id={id} x2="0" y2="1">
            <stop stopColor="var(--chart-0)" stopOpacity=".42"/><stop offset="1" stopColor="var(--chart-0)" stopOpacity=".02"/>
          </linearGradient></defs>
          {[8,36,64,92,120].map(y => <path key={y} d={'M0 '+y+'h600'} stroke="var(--line)" strokeDasharray="4 4"/>)}
          {positions ? rows.map((r,i) => fields.map((key,k) => {
            const w = Math.min(18,195/rows.length)
            return <rect key={key+i} x={x(i)+(k ? 1 : -w-1)} width={w} y={120-height(r[key])} height={height(r[key])} rx="2" fill={'var(--chart-'+k+')'}/>
          })) : <>
            <polygon points={x(0)+',120 '+points+' '+x(rows.length-1)+',120'} fill={'url(#'+id+')'}/>
            <polyline points={points} fill="none" stroke="var(--chart-0)" strokeWidth="3" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
          </>}
        </svg>
        {rows.map((r,i) => <button key={r.day_key} aria-label={day(r.day_key)+' · '+text(r)} aria-pressed={index===i}
          onMouseEnter={() => select(i)} onClick={() => select(i)} onFocus={() => select(i)}>
          {!positions && <span style={{bottom:(6+height(r.paid_khr))/1.26+'%'}}/>}
        </button>)}
      </div>
      <div className="flex justify-between text-xs text-muted">{[0,Math.floor(rows.length/2),rows.length-1].map(i => <span key={i}>{day(rows[i].day_key)}</span>)}</div>
      <p className="mt-3 text-sm font-bold">{day(focus.day_key)} · {text(focus)}</p>
      <p className="mt-1 text-xs text-muted">{positions ? 'Units by movement date' : 'Paid orders by order date · Test payments excluded'} · Cambodia time</p>
    </div>
    {positions ? <Ring title="Current stock" unit="positions" data={[['Above reorder point',total-low-out],['Low stock',low],['Out of stock',out]]}/> :
      <Ring title="Payment status" unit="orders" data={[['Paid',sum(rows,'paid')],['Pending',sum(rows,'pending')],['Closed or refunded',sum(rows,'closed')]]}/>}
  </div>
}

export default function Insights({base = '', warehouse, summary}) {
  const [days, period] = useState(7)
  const query = new URLSearchParams({days})
  if (warehouse) query.set('warehouse',warehouse)
  const read = useRead(base + 'insights?' + query)
  const positions = summary?.filter(row => !warehouse || row.warehouse_id === warehouse)
  return <section className="bb-ins mt-6 rounded-3xl border border-line bg-panel p-5 sm:p-7">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-xl"><ChartNoAxesCombined size={21} className="text-brand"/>{base ? 'Stock movement' : 'Paid spending'}</h2>
      <div className="ins-period">{[7,30].map(d => <button key={d} aria-pressed={days===d} onClick={() => period(d)}>{d} days</button>)}</div>
    </div>
    <ReadState read={read} noun="dashboard activity"/>
    {read.rows?.length ? <Chart key={query.toString()} rows={read.rows} positions={positions}/> : read.rows && <p>No activity yet.</p>}
  </section>
}
