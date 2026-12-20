import test from 'node:test'
import assert from 'node:assert/strict'
import { actionData, netCash } from '../../admin/src/features/orders/workflow.js'

test('dispatch requires tracking and closed orders cannot advance', () => {
  assert.throws(() => actionData({ stage: 'Packed' }, { note: ' ' }))
  assert.deepEqual(actionData({ stage: 'Packed' }, { note: ' TRK-466 ' }),
    { action: 'dispatch', note: 'TRK-466', amountKhr: null })
  assert.throws(() => actionData({ stage: 'Cancelled' }, {}))
})

test('cash records match the seller share and net cash remains exact', () => {
  const order = { stage: 'Delivered', total_khr: '18000' }
  for (const amount of ['17999', '18001', 'invalid', '18000.0']) {
    assert.throws(() => actionData(order, { note: 'COD', amount }))
  }
  assert.equal(actionData(order, { amount: '18000', note: 'RC-1' }).amountKhr, 18000)
  assert.equal(netCash({ collected_khr: '9007199254740993', refunded_khr: '2000' }), 9007199254738993n)
})
