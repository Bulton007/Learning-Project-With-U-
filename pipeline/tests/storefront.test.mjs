import test from 'node:test'
import assert from 'node:assert/strict'
import { subtotal, itemRequest } from '../../web/src/features/cart/shopping.js'
import { catalogPath, defaults, priceError } from '../../web/src/features/catalog/filters.js'

test('search retains punctuation and combines stock, price and pagination', () => {
  const path = catalogPath({ ...defaults, search: '  R&D + USB-C  ', page: 2, minimum: '0', inStock: true })
  assert.deepEqual(Object.fromEntries(new URLSearchParams(path.split('?')[1])), {
    search: 'R&D + USB-C', offset: '24', limit: '12', minimum: '0', inStock: 'true', sort: 'newest',
  })
  assert.ok(priceError({ minimum: '65', maximum: '10' }))
  assert.ok(priceError({ maximum: '2.50' }))
  assert.ok(priceError({ minimum: '9007199254740992' }))
  assert.equal(priceError({ minimum: '0', maximum: '0' }), '')
})

test('subtotal is precise beyond safe integers and excludes unfulfillable lines', () => {
  const line = { quantity: 2, available: '2', active: true, line_khr: '9007199254740993' }
  assert.equal(subtotal([line, { ...line, active: false }, { ...line, available: '1' },
    { ...line, line_khr: '100' }]), 9007199254741093n)
})

test('cart sends absolute quantities and deletion checks the previous count', () => {
  const [path, options] = itemRequest('cart', 'abc', 3, 2)
  assert.equal(path, 'cart/abc')
  assert.deepEqual(JSON.parse(options.body), { quantity: 3, previous: 2 })
  assert.deepEqual(itemRequest('cart', 'abc', 0, 3), ['cart/abc?previous=3', { method: 'DELETE' }])
  assert.deepEqual(itemRequest('wishlist', 'abc', 1), ['wishlist/abc', { method: 'PUT' }])
})
