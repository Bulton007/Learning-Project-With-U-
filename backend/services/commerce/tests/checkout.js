import assert from 'node:assert/strict'

export async function checkout(call, query, token, second, laptop) {
  const [extra] = await query(`
    DECLARE @seller uniqueidentifier=NEWID(), @product uniqueidentifier=NEWID(),
      @sku uniqueidentifier=NEWID(), @first uniqueidentifier=NEWID(), @second uniqueidentifier=NEWID();
    INSERT commerce.sellers(id,name) VALUES(@seller,'Checkout Lab');
    INSERT commerce.products(id,name,category) VALUES(@product,'Studio stand','furniture');
    INSERT commerce.skus(id,seller_id,product_id,code,price_khr) VALUES(@sku,@seller,@product,'STD-80',40000);
    INSERT commerce.warehouses(id,seller_id,code,name)
      VALUES(@first,@seller,'LAB1','East'),(@second,@seller,'LAB2','West');
    INSERT commerce.stock_positions(seller_id,warehouse_id,sku_id,on_hand)
      VALUES(@seller,@first,@sku,1),(@seller,@second,@sku,2);
    SELECT @sku AS id;`)
  const quote = (status = 200, who = token) => call('/checkout/quote', status, who, {})
  const place = (body, status = 200, who = token) => call('/checkout', status, who, body)
  const add = (id, quantity, who = token) =>
    call('/cart/' + id, 200, who, { previous: 0, quantity }, null, 'PUT')
  const available = async () => Number((await call('/catalog/' + extra.id, 200))[0].available)
  await quote(401, null)
  await quote(409)
  await add(extra.id, 3)
  await add(laptop.sku_id, 1)
  const review = await quote()
  assert.equal(review.items.length, 2)
  assert.equal(review.subtotal_khr, '3620000')
  assert.equal(review.delivery_khr, '16000')
  assert.equal(review.total_khr, '3636000')
  assert.equal(await available(), 3)
  const input = { quoteId: review.quote_id, recipient: 'Customer', phone: '+85512345678',
    address: 'House 24, Street 20', city: 'Phnom Penh', method: 'cash_on_delivery' }
  await place({ ...input, method: 'unsupported' }, 400)
  await place({ ...input, totalKhr: 1 }, 400)
  await place({ ...input, address: '  ' }, 400)
  await place(input, 409, second)
  await query("UPDATE commerce.skus SET price_khr=41000 WHERE code='STD-80'")
  await place(input, 409)
  assert.equal((await call('/cart', 200, token)).length, 2)
  assert.equal(await available(), 3)
  await query("UPDATE commerce.skus SET price_khr=40000 WHERE code='STD-80'")
  await query("UPDATE commerce.checkout_quotes SET expires_at=DATEADD(minute,-1,SYSUTCDATETIME())")
  await place(input, 409)

  // Two customers can review the last units, but only one can purchase them.
  await add(extra.id, 3, second)
  const competitor = await quote(200, second)
  const current = { ...input, quoteId: (await quote()).quote_id }
  const [receipt, retry] = await Promise.all([place(current), place(current)])
  assert.deepEqual(receipt, retry)
  assert.equal(receipt.total_khr, '3636000')
  assert.equal(receipt.payment_status, 'pending')
  assert.equal(receipt.method, 'cash_on_delivery')
  assert.equal(await available(), 0)
  assert.deepEqual(await call('/cart', 200, token), [])
  await place({ ...current, recipient: 'Changed name' }, 409)
  await place({ ...input, quoteId: competitor.quote_id }, 409, second)
  assert.equal((await call('/cart', 200, second)).length, 1)
  const orders = await call('/orders?view=Active', 200, token)
  const order = orders.find(o => o.reference === receipt.reference)
  assert.equal(order.items.length, 3)
  assert.equal(order.items.reduce((n, row) => n + row.reserved, 0), 4)
  const path = '/orders/' + receipt.order_id
  assert.deepEqual(await call(path + '/delivery', 200, second), [])
  await call(path + '/cancel', 403, second, {})
  const [destination] = await call(path + '/delivery', 200, token)
  assert.equal(destination.address, input.address)
  assert.equal(destination.can_cancel, true)
  const [cancelled] = await call(path + '/cancel', 200, token, {})
  assert.equal(cancelled.payment_status, 'voided')
  assert.equal(cancelled.can_cancel, false)
  await call(path + '/cancel', 200, token, {})
  assert.equal(await available(), 3)
  assert.equal((await call('/orders?view=Cancelled', 200, token))[0].reference, receipt.reference)

  // A split order becomes ineligible for full cancellation on first dispatch.
  const later = await place({ ...input, quoteId: competitor.quote_id }, 200, second)
  await query(`
    DECLARE @staff uniqueidentifier=(SELECT id FROM commerce.accounts WHERE email='staff@example.test');
    INSERT commerce.seller_roles(seller_id,account_id,role_name)
      SELECT id,@staff,'fulfillment' FROM commerce.sellers WHERE name='Checkout Lab';
    DECLARE @events commerce.MovementBatch;
    INSERT @events(event_id,position_id,units,order_line_id,reason)
      SELECT TOP (1) NEWID(),l.position_id,1,l.id,'Shipping test' FROM commerce.order_lines l
      JOIN commerce.orders o ON o.id=l.order_id JOIN commerce.accounts a ON a.id=o.customer_id
      WHERE a.email='another-customer@example.test';
    EXEC commerce.PostStockMovements @staff,'dispatch',@events;`)
  await call('/orders/' + later.order_id + '/cancel', 409, second, {})
  assert.equal(await available(), 0)
}
