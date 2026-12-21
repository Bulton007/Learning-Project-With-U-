// Use integer arithmetic for SQL bigint amounts and inventory counts. Only
// convert a bounded percentage to Number when drawing a chart.
export function count(value) {
  try {
    const n = BigInt(value ?? 0)
    return n > 0n ? n : 0n
  } catch {
    return 0n
  }
}
export const sum = values => values.reduce((total, value) => total + count(value), 0n)
export const percent = (value, total) => total > 0n
  ? Number(count(value) * 10000n / total) / 100
  : 0

export function stockOverview(summary, warehouse = '') {
  const rows = summary.filter(row => !warehouse || row.warehouse_id === warehouse)
  const positions = sum(rows.map(row => row.positions))
  const low = sum(rows.map(row => row.low_stock))
  const out = sum(rows.map(row => row.out_of_stock))
  return {
    positions,
    health: [
      { label: 'In stock', value: count(positions - low - out), color: 'good' },
      { label: 'Low stock', value: low, color: 'warning' },
      { label: 'Out of stock', value: out, color: 'bad' },
    ],
    warehouses: rows.map(row => ({
      id: row.warehouse_id, label: row.name + ' · ' + row.code,
      values: [count(row.available), count(row.incoming)],
    })),
  }
}

const states = [
  { label: 'Active', color: 'primary', statuses: ['Confirmed', 'Preparing', 'In transit', 'Partially delivered'] },
  { label: 'Delivered', color: 'good', statuses: ['Delivered'] },
  { label: 'Cancelled', color: 'bad', statuses: ['Cancelled'] },
  { label: 'Returns', color: 'warning', statuses: ['Returned', 'Partially returned'] },
]
const month = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })

// Charts describe at most the most recent 25 orders, not net spending or
// a complete history. Group months in UTC consistently with the SQL dates.
export function orderOverview(orders) {
  const rows = orders.slice(0, 25)
  const statuses = states.map(({ label, color, statuses }) => ({
    label, color, value: BigInt(rows.filter(row => statuses.includes(row.status)).length),
  }))
  const other = BigInt(rows.length) - sum(statuses.map(item => item.value))
  if (other > 0n) statuses.push({ label: 'Other', color: 'neutral', value: other })
  const byMonth = new Map()
  for (const row of rows) {
    const time = new Date(row.created_at)
    if (Number.isNaN(time.getTime())) continue
    const key = time.toISOString().slice(0, 7)
    byMonth.set(key, (byMonth.get(key) ?? 0n) + count(row.total_khr))
  }
  return {
    orderCount: rows.length,
    value: sum(rows.map(row => row.total_khr)),
    statuses,
    months: [...byMonth.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([id, value]) => ({
      id, label: month.format(new Date(id + '-01T00:00:00Z')), values: [value],
    })),
  }
}
