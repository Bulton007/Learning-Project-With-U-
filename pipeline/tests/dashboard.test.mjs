import test from 'node:test'
import assert from 'node:assert/strict'
import { availability, filterInventory } from '../../admin/src/features/inventory/stock.js'
import { selectOrders } from '../../web/src/features/orders/tracking.js'
import { money } from '../../web/src/shared/money.js'

const stock = { onHand: 12, held: 3, reserved: 4, incoming: 8, threshold: 5 }

test('incoming units stay excluded and threshold is inclusive', () => {
  assert.deepEqual(availability(stock), { available: 5, status: 'Low stock' })
  assert.equal(availability({ ...stock, held: 2 }).status, 'In stock')
  assert.equal(availability({ ...stock, held: 8 }).status, 'Out of stock')
})

test('invalid counts cannot produce sellable inventory', () => {
  for (const held of [9, -1, 1.5, NaN]) assert.throws(() => availability({ ...stock, held }), RangeError)
})

test('incoming and product filters work together', () => {
  const rows = [{ name: 'Orbit', sku: 'KB-10', incoming: 3 }, { name: 'Arc', sku: 'KB-11', incoming: 0 }]
  assert.deepEqual(filterInventory(rows, 'Incoming', ' kb-1 '), [rows[0]])
  assert.deepEqual(filterInventory(rows, 'All', 'ARC'), [rows[1]])
})

test('active orders exclude delivered and cancelled orders', () => {
  const orders = ['Delivered', 'Preparing', 'Cancelled'].map(status => ({ status }))
  assert.deepEqual(selectOrders(orders, 'Active'), [orders[1]])
  assert.deepEqual(selectOrders(orders, 'Delivered'), [orders[0]])
  assert.deepEqual(selectOrders(orders, 'All'), orders)
})

test('KHR shows whole riel', () => assert.equal(money(2308000), '2,308,000 KHR'))
