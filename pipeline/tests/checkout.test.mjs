import test from 'node:test'
import assert from 'node:assert/strict'
import { destination, deliveryError, previewText } from '../../web/src/features/checkout/client.js'

test('delivery keeps local number prefixes and accepts international formatting', () => {
  const details = destination({ recipient: ' Sok ', phone: '012 345-678', address: ' Street 55 ', city: 'ភ្នំពេញ' })
  assert.deepEqual(details, { recipient: 'Sok', phone: '012345678', address: 'Street 55', city: 'ភ្នំពេញ' })
  assert.equal(deliveryError(details), '')
  assert.equal(deliveryError({ ...details, phone: '+85512345678' }), '')
  for (const phone of ['123', '0012abc4567', '+1234567891234567']) {
    assert.ok(deliveryError({ ...details, phone }))
  }
  assert.ok(deliveryError({ ...details, recipient: '' }))
})

test('the QR preview encodes a plain text demo with no payment destination', () => {
  assert.equal(previewText('3508000'), 'ByteBay demo only. No payment. 3508000 KHR')
})
