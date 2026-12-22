import { returns } from './returns.js'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'

export async function payments(call, query, staff, buyer) {
  const [sku] = await query(`
    DECLARE @p uniqueidentifier=NEWID();
    INSERT commerce.products(id,name,category) VALUES(@p,'KHQR test','accessory');
    INSERT commerce.skus(seller_id,product_id,code,price_khr)
      SELECT id,@p,'QR-LAB',10000 FROM commerce.sellers WHERE name='Order Lab A';
    INSERT commerce.stock_positions(seller_id,warehouse_id,sku_id,on_hand)
      SELECT k.seller_id,w.id,k.id,4 FROM commerce.skus k JOIN commerce.warehouses w ON w.seller_id=k.seller_id
      WHERE k.product_id=@p;
    SELECT seller_id,id FROM commerce.skus WHERE product_id=@p;`)
  const base = '/sellers/' + sku.seller_id
  const place = async () => {
    await call('/cart/' + sku.id, 200, buyer, { previous: 0, quantity: 1 }, null, 'PUT')
    const quote = await call('/checkout/quote', 200, buyer, {})
    assert.equal(quote.khqr, 'sit')
    const input = { quoteId: quote.quote_id, recipient: 'Buyer', phone: '012345678',
      address: 'Street 123', city: 'Phnom Penh', method: 'khqr' }
    const receipt = await call('/checkout', 200, buyer, input)
    assert.deepEqual(await call('/checkout', 200, buyer, input), receipt)
    await call('/checkout', 409, buyer, { ...input, method: 'cash_on_delivery' })
    return receipt.order_id
  }
  const spending = async () => (await call('/insights', 200, buyer)).reduce((n,r) => n + BigInt(r.paid_khr), 0n)
  const before = await spending()
  const order = await place()
  const path = '/payments/' + order + '/verify'
  await call('/payments', 401)
  await call('/payments?state=bad', 400, buyer)
  await call('/payments?limit=101', 400, buyer)
  await call('/payments?offset=-1', 400, buyer)
  await call(path, 403, staff, {})
  await call('/orders/' + order + '/cancel', 403, buyer, {})
  await call(base + '/payments', 403, staff)
  await query(`INSERT commerce.seller_roles(account_id,seller_id,role_name)
    SELECT id,'${sku.seller_id}','manager' FROM commerce.accounts WHERE email='shopper@example.test'`)
  await call(base + '/payments', 403, buyer)
  const step = (action, status = 200, note = '') =>
    call(base + '/orders/' + order + '/actions', status, staff, { action, note }, randomUUID())
  await step('accept', 409)
  const [awaiting] = await call(base + '/orders/' + order, 200, staff)
  await call(base + '/orders/' + order + '/window', 409, staff,
    { day: awaiting.first_day, slot: 'morning', version: 0 })
  const qr = await call(path, 200, buyer, { status: 'paid', amount: 1 })
  assert.equal(qr.status, 'pending')
  assert.match(qr.image, /^iVBOR/)
  assert.equal(qr.lookup_id, undefined)
  assert.equal((await call(base + path, 200, staff, {})).image, undefined)
  const due = id => query(`UPDATE commerce.qr_sessions SET next_check=SYSUTCDATETIME() WHERE order_id='${id}'`)
  await due(order)
  const paid = await call(base + path, 200, staff, {})
  assert.equal(paid.status, 'paid')
  assert.equal((await call(path, 200, buyer, {})).image, null)
  const [item] = await call('/payments?state=paid', 200, buyer)
  assert.equal(item.bank_hash, '1'.repeat(64))
  assert.equal(item.amount_khr, '18000')
  assert.equal((await call(base + '/payments?state=paid', 200, staff))[0].order_id, order)
  await step('accept')
  await step('pack')
  await step('dispatch', 200, 'TRACK')
  await step('deliver')
  await step('collect', 409)
  // No issued QR means the expired reservation can be released safely.
  const expired = await place()
  await query(`UPDATE commerce.qr_sessions SET expires_at=DATEADD(minute,-1,SYSUTCDATETIME()) WHERE order_id='${expired}'`)
  assert.equal((await call('/payments/' + expired + '/verify', 200, buyer, {})).status, 'voided')
  const other = await place()
  const firstPage = await call('/payments?limit=1', 200, buyer)
  const secondPage = await call('/payments?limit=1&offset=1', 200, buyer)
  assert.equal(firstPage.length, 1)
  assert.equal(secondPage.length, 1)
  assert.equal(firstPage[0].filtered_count, secondPage[0].filtered_count)
  assert.notEqual(firstPage[0].order_id, secondPage[0].order_id)
  const sellerPage = await call(base + '/payments?state=paid&limit=1', 200, staff)
  assert.equal(sellerPage.length, 1)
  await call(base + '/payments?limit=0', 400, staff)
  const otherPath = '/payments/' + other + '/verify'
  await call(otherPath, 200, buyer, {})
  await due(other)
  const duplicate = await call(otherPath, 200, buyer, {})
  assert.equal(duplicate.status, 'pending')
  assert.equal(duplicate.reviewed, true)
  assert.equal(duplicate.image, null)
  assert.equal(await spending(), before, 'sandbox orders excluded')
  assert.ok((await call(base + '/insights', 200, staff)).some(r => Number(r.dispatched) > 0))
  const updates = await call('/notifications', 200, buyer)
  for (const kind of ['paid', 'dispatch', 'deliver']) {
    assert.ok(updates.some(r => r.order_id === order && r.kind === kind))
  }
  const review = updates.find(r => r.order_id === other && r.kind === 'review')
  assert.ok(review?.unread)
  const read = { ids: [review.notice_key] }
  assert.equal((await call('/notifications/read', 200, staff, read)).acknowledged, 0)
  assert.equal((await call('/notifications/read', 200, buyer, read)).acknowledged, 1)
  await returns(call, query, staff, buyer, sku, order, spending)
  await query(`DELETE FROM commerce.seller_roles WHERE seller_id='${sku.seller_id}' AND account_id=(
    SELECT id FROM commerce.accounts WHERE email='shopper@example.test')`)
}
