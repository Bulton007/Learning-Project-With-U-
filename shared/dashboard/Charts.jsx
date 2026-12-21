import { ChartNoAxesColumnIncreasing, ChartPie } from 'lucide-react'
import { percent, sum } from './analytics'
import './charts.css'

const formatCount = value => new Intl.NumberFormat('en-US').format(value)
const swatch = color => 'var(--chart-' + color + ')'

export function ChartCard({ title, subtitle, kind, detail, children }) {
  const Icon = kind === 'pie' ? ChartPie : ChartNoAxesColumnIncreasing
  return <section className="analytics-card" aria-label={title}>
    <header className="analytics-header">
      <div>
        <h3>{title}</h3>
        <p>{subtitle}</p>
      </div>
      <span className="analytics-icon" aria-hidden="true"><Icon size={20}/></span>
    </header>
    {detail}
    {children}
  </section>
}

export function DonutChart({ items, centerLabel, selected, select, empty }) {
  const total = sum(items.map(item => item.value))
  let offset = 0n
  const gradient = total ? items.filter(item => item.value > 0n).map(item => {
    const start = percent(offset, total)
    offset += item.value
    return swatch(item.color) + ' ' + start + '% ' + percent(offset, total) + '%'
  }).join(', ') : ''
  return <div className="analytics-donut-layout">
    <div className="analytics-ring" style={gradient ? { background: 'conic-gradient(' + gradient + ')' } : undefined}
      aria-hidden="true">
      <div className="analytics-ring-inner">
        <strong>{formatCount(total)}</strong><span>{centerLabel}</span>
      </div>
    </div>
    <div className="analytics-legend">
      {items.map(item => {
        const label = <>
          <span className="analytics-swatch" style={{ background: swatch(item.color) }}/>
          <span className="analytics-label">{item.label}</span>
          <b>{formatCount(item.value)}</b>
          <small>{total > 0n && item.value > 0n && percent(item.value, total) < 1
            ? '<1%' : Math.round(percent(item.value, total)) + '%'}</small>
        </>
        return select ? <button type="button" key={item.label}
          aria-pressed={selected === item.label} className="analytics-legend-row" onClick={() => select(item.label)}>{label}</button>
          : <div key={item.label} className="analytics-legend-row">{label}</div>
      })}
      {!total && <p className="analytics-empty">{empty}</p>}
    </div>
  </div>
}

export function BarChart({ rows, series, format = formatCount, empty }) {
  const maximum = rows.reduce((max, row) =>
    row.values.reduce((peak, value) => value > peak ? value : peak, max), 0n)
  return <>
    {series.length > 1 && <div className="analytics-series">
      {series.map(item => <span key={item.label}><i className="analytics-swatch" style={{ background: swatch(item.color) }}/>{item.label}</span>)}
    </div>}
    {!rows.length ? <p className="analytics-empty" role="status">{empty}</p> :
      <div className="analytics-bars" tabIndex={rows.length > 5 ? 0 : undefined} aria-label="Chart values">
        {rows.map(row => <div className="analytics-bar-group" key={row.id}>
          <p>{row.label}</p>
          {row.values.map((value, i) => <div className="analytics-bar-line" key={series[i].label}>
            <div className="analytics-track" aria-hidden="true">
              <div style={{ width: percent(value, maximum) + '%', background: swatch(series[i].color) }}/>
            </div>
            <strong title={series[i].label + ': ' + format(value)}>
              <span className="sr-only">{series[i].label}: </span>{format(value)}
            </strong>
          </div>)}
        </div>)}
      </div>}
  </>
}
