import { BarChart, ChartCard, DonutChart } from '../../../../shared/dashboard/Charts'
import { orderOverview } from '../../../../shared/dashboard/analytics'
import { money } from '../../../../shared/dashboard/money'
import { ReadState } from '../../../../shared/dashboard/reads'

export default function OrderAnalytics({ read }) {
  if (!read.rows) return <ReadState read={read} noun="order analytics"/>
  const overview = orderOverview(read.rows)
  const total = read.rows[0]?.filtered_count ?? overview.orderCount
  const scope = overview.orderCount < Number(total)
    ? 'Latest ' + overview.orderCount + ' of ' + total + ' orders'
    : 'All ' + overview.orderCount + ' orders'
  return <div className="analytics-grid">
    <ChartCard title="Order status" subtitle={scope} kind="pie">
      <DonutChart items={overview.statuses} centerLabel="orders" empty="No order history yet."/>
    </ChartCard>
    <ChartCard title="Order value by month" subtitle={scope + ' · original totals, before returns or cancellations'} kind="bar"
      detail={<div className="analytics-detail"><strong>{money(overview.value)}</strong><span>Original order value</span></div>}>
      <BarChart rows={overview.months} series={[{ label: 'Original order value', color: 'primary' }]}
        format={money} empty="Monthly order values will appear after your first order."/>
    </ChartCard>
  </div>
}
