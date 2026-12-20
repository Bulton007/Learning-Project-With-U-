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
