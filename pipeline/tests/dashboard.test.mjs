import test from 'node:test'
import assert from 'node:assert/strict'
import { totals, inventoryQuery, pageSize } from '../../admin/src/features/inventory/stock.js'
import { breakdown, orderStage } from '../../web/src/features/orders/tracking.js'
import { money } from '../../shared/dashboard/money.js'

test('warehouse totals handle SQL bigint strings and exclude incoming units from available', () => {
  const warehouses = [
    { warehouse_id: 'a', available: '5', incoming: '800', low_stock: 1, out_of_stock: 0 },
    { warehouse_id: 'b', available: '2', incoming: '1', low_stock: 2, out_of_stock: 1 },
  ]
  assert.deepEqual(totals(warehouses, ''), { available: 7n, incoming: 801n, low_stock: 3n, out_of_stock: 1n })
  assert.equal(totals(warehouses, 'a').available, 5n)
  assert.equal(totals([], '').available, 0n)
})

test('search is one escaped parameter, paging excludes the lookahead row', () => {
  const query = inventoryQuery({ page: 2, status: 'Low stock', search: ' A&B + ?# ', warehouse: 'a' })
  const params = new URLSearchParams(query.split('?')[1])
  assert.deepEqual(Object.fromEntries(params), {
    limit: String(pageSize + 1), offset: String(2 * pageSize), status: 'Low stock', warehouse: 'a', search: 'A&B + ?#',
  })
})

test('dispatch, delivery and returns cannot double-count units', () => {
  const line = { quantity: 10, reserved: 2, cancelled: 1, dispatched: 6, delivered: 4, returned: 3 }
  const parts = breakdown(line)
  assert.deepEqual(parts, [['Confirmed', 1], ['Preparing', 2], ['In transit', 2],
    ['Delivered', 1], ['Returned', 3], ['Cancelled', 1]])
  assert.equal(parts.reduce((sum, [, n]) => sum + n, 0), line.quantity)
})

test('tracking reflects partial shipments and stops on cancellation', () => {
  assert.equal(orderStage('Cancelled'), -1)
  assert.equal(orderStage('Preparing'), 1)
  assert.equal(orderStage('Partially delivered'), 2)
  assert.equal(orderStage('Returned'), 3)
})

test('KHR shows whole riel', () => assert.equal(money('2308000'), '2,308,000 KHR'))

test('charts use warehouse totals, not paginated stock rows; health segments are disjoint', async () => {
  const { stockOverview, percent } = await import('../../shared/dashboard/analytics.js')
  const rows = [
    { warehouse_id: 'a', name: 'Phnom Penh', code: 'PP', positions: 12, low_stock: 2, out_of_stock: 1, available: '30', incoming: '42' },
    { warehouse_id: 'b', name: 'Siem Reap', code: 'SR', positions: '4', low_stock: 1, out_of_stock: 0, available: '8', incoming: '0' },
  ]
  const all = stockOverview(rows)
  assert.equal(all.positions, 16n)
  assert.deepEqual(all.health.map(i => i.value), [12n, 3n, 1n])
  assert.equal(percent(all.health[0].value, all.positions), 75)
  assert.deepEqual(all.warehouses.map(w => w.values), [[30n, 42n], [8n, 0n]])
  assert.deepEqual(stockOverview(rows, 'b').health.map(i => i.value), [3n, 1n, 0n])
  assert.deepEqual(stockOverview([], '').health.map(i => i.value), [0n, 0n, 0n])
  assert.equal(percent(0n, 0n), 0)
})

test('order charts use original KHR amounts, UTC month and exclusive statuses for 25 recent orders', async () => {
  const { orderOverview } = await import('../../shared/dashboard/analytics.js')
  const sample = [
    { status: 'Partially delivered', created_at: '2026-12-01T00:01:00Z', total_khr: '9007199254740993' },
    { status: 'Partially returned', created_at: '2026-11-30T23:59:00Z', total_khr: '200000' },
    { status: 'Cancelled', created_at: '2026-11-12T00:00:00Z', total_khr: '300000' },
    { status: 'Delivered', created_at: '2026-11-03T00:00:00Z', total_khr: '1000000' },
  ]
  const chart = orderOverview(sample)
  assert.deepEqual(chart.statuses.map(i => i.value), [1n, 1n, 1n, 1n])
  assert.deepEqual(chart.months.map(i => i.values[0]), [1500000n, 9007199254740993n])
  assert.equal(chart.value, 9007199256240993n)
  assert.equal(orderOverview(Array(30).fill(sample[0])).orderCount, 25)
  assert.equal(orderOverview([]).value, 0n)
  assert.equal(orderOverview([{ status: 'Unexpected', total_khr: '0', created_at: 'bad' }]).statuses.at(-1).value, 1n)
})
