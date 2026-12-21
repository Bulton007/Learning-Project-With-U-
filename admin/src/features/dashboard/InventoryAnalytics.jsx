import { BarChart, ChartCard, DonutChart } from '../../../../shared/dashboard/Charts'
import { stockOverview } from '../../../../shared/dashboard/analytics'

export default function InventoryAnalytics({ rows, warehouse, status, filter }) {
  const overview = stockOverview(rows, warehouse)
  return <div className="analytics-grid">
    <ChartCard title="Stock health" subtitle="SKU positions across selected warehouses" kind="pie">
      <DonutChart items={overview.health} centerLabel="positions" selected={status}
        select={next => filter(next === status ? 'All' : next)}
        empty="No stock positions in this selection."/>
    </ChartCard>
    <ChartCard title="Warehouse supply" subtitle="Available units compared with open incoming units" kind="bar">
      <BarChart rows={overview.warehouses} series={[
        { label: 'Available', color: 'primary' }, { label: 'Incoming', color: 'good' },
      ]} empty="No warehouses in this selection."/>
    </ChartCard>
  </div>
}
