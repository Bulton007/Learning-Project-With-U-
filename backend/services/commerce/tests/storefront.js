import { verifyEmail } from './account-security.js'
import { payments } from './payments.js'
import { sellerOrders } from './seller-orders.js'
import { checkout } from './checkout.js'
import { randomBytes } from 'node:crypto'
import assert from 'node:assert/strict'

export async function storefront(call, query, token, ids) {
  const otherUser = { email: 'another-customer@example.test', password: randomBytes(25).toString('hex') }
  await call('/auth/register', 204, null, { ...otherUser, displayName: 'Second shopper' })
  const { accessToken: second } = await call('/auth/login', 200, null, otherUser)
  await verifyEmail(call, second, otherUser.email)
  const put = (path, data, status = 200) => call(path, status, token, data, null, 'PUT')
  const remove = (path, status = 200) => call(path, status, token, null, null, 'DELETE')
  await call('/cart', 401)
  await call('/wishlist', 401)
  await call('/catalog?limit=49', 400)
  await call('/catalog?minimum=5&maximum=2', 400)
  const options = await call('/catalog/options', 200)
  assert.ok(options.some(row => row.seller === 'Circuit Hub'))
  const [laptop] = await call('/catalog?search=nb-14&category=laptop&inStock=true&sellerId=' +
    ids.seller + '&minimum=3500000&maximum=3500000', 200)
  assert.equal(Number(laptop.available), 3)
  assert.equal(laptop.sku, 'NB-14')
  const details = '/catalog/' + laptop.sku_id
  const [product] = await call(details, 200)
  assert.deepEqual(product.specs, {})
  for (const field of ['warehouse_id', 'supplier', 'held', 'reserved', 'cost_khr']) {
    assert.equal(field in product, false)
  }
  const [mouse] = await call('/catalog?search=mouse&sort=price_asc&limit=1', 200)
  assert.equal(mouse.total, 2)
  assert.equal(Number(mouse.price_khr), 48000)
  const [other] = await call('/catalog?search=mouse&sort=price_asc&limit=1&offset=1', 200)
  assert.notEqual(other.seller_id, mouse.seller_id)
  assert.deepEqual(await call('/catalog?search=mouse&inStock=true', 200), [])
  const [hidden] = await query("SELECT id FROM commerce.skus WHERE code='HEAD-01'")
  assert.deepEqual(await call('/catalog/' + hidden.id, 200), [])
  await put('/wishlist/' + hidden.id, null, 409)

  assert.deepEqual(await call('/wishlist?actorId=' + ids.buyer, 200, token), [])
  const wish = '/wishlist/' + mouse.sku_id
  await put(wish)
  assert.equal((await put(wish)).length, 1)
  assert.equal((await call('/saved-items', 200, token))[0].sku_id, mouse.sku_id)
  assert.deepEqual(await call('/wishlist', 200, second), [])
  await put('/wishlist/' + laptop.sku_id)
  const firstPage = await call('/saved-items?limit=1', 200, token)
  const secondPage = await call('/saved-items?limit=1&offset=1', 200, token)
  assert.equal(firstPage.length, 1)
  assert.equal(secondPage.length, 1)
  assert.equal(firstPage[0].total, 2)
  assert.equal(secondPage[0].total, 2)
  assert.notEqual(firstPage[0].sku_id, secondPage[0].sku_id)
  assert.deepEqual(await call('/saved-items?limit=1&offset=2', 200, token), [])
  await call('/saved-items?limit=101', 400, token)
  await remove('/wishlist/' + laptop.sku_id)
  assert.deepEqual(await remove(wish), [])

  const cart = '/cart/' + laptop.sku_id
  const item = { quantity: 2, previous: 0 }
  await call(cart, 401, null, item, null, 'PUT')
  await put(cart, { ...item, priceKhr: 1 }, 400)
  await put(cart, { ...item, quantity: -1 }, 400)
  await put('/cart/' + mouse.sku_id, item, 409)
  await put(cart, item)
  assert.equal((await put(cart, item))[0].line_khr, '7000000')
  assert.deepEqual(await call('/cart', 200, second), [])
  await call(cart + '?previous=2', 200, second, null, null, 'DELETE')
  assert.equal((await call('/cart', 200, token))[0].quantity, 2)
  await put(cart, { quantity: 4, previous: 2 }, 409)
  await put(cart, { quantity: 1, previous: 0 }, 409)
  await remove(cart + '?previous=1', 409)
  assert.equal((await call('/cart', 200, token))[0].quantity, 2)
  assert.equal(Number((await call(details, 200))[0].available), 3)
  await query("UPDATE commerce.skus SET price_khr=3600000 WHERE code='NB-14'")
  assert.equal((await call('/cart', 200, token))[0].line_khr, '7200000')
  await query("UPDATE commerce.skus SET price_khr=3500000 WHERE code='NB-14'")
  assert.deepEqual(await remove(cart + '?previous=2'), [])
  await checkout(call, query, token, second, laptop)
  await sellerOrders(call, query, token, second)
  await payments(call, query, token, second)
}
