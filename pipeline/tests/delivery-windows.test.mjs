import test from 'node:test'
import assert from 'node:assert/strict'
import { canSchedule, deliveryDays, windowLabel } from '../../shared/dashboard/deliveryWindows.js'
import { ordersStore } from '../../backend/services/commerce/src/orders/service.js'

test('delivery dates follow the API calendar across leap days and year boundaries', () => {
  assert.deepEqual(deliveryDays({ first_day: '2028-02-28', last_day: '2028-03-01' }),
    ['2028-02-28','2028-02-29','2028-03-01'])
  const range = deliveryDays({ first_day: '2026-12-20', last_day: '2027-01-18' })
  assert.equal(range.length, 30)
  assert.equal(range.at(-1), '2027-01-18')
  assert.match(windowLabel('2027-01-01','morning'), /1 Jan 2027 · 08:00–12:00/)
})

test('only unshipped, eligible shipments offer time selection', () => {
  for (const stage of ['New','Accepted','Packed','Awaiting payment','Shipped','Delivered','Delivered (QR)','Cancelled']) {
    assert.equal(canSchedule({ first_day: '2027-01-01', stage }), ['New','Accepted','Packed'].includes(stage))
  }
})

test('invalid dates, slots and sender flags fail before accessing SQL Server', async () => {
  const store = ordersStore({ request: () => assert.fail('unexpected query') }, null)
  const window = { day: '2027-02-03', slot: 'morning', version: 0 }
  for (const change of [{ day: '2027-02-29' }, { day: '2027-13-01' }, { slot: 'night' }]) {
    await assert.rejects(store.deliveryWindow({ confirmed: false, window: { ...window, ...change } }),
      e => e instanceof RangeError || e instanceof TypeError)
  }
  await assert.rejects(store.deliveryWindow({ confirmed: 'false', window }), TypeError)
})
