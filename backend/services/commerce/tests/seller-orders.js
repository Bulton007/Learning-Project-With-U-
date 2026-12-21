import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'

export async function sellerOrders(call, query, staff, buyer) {
  const sellers = await query(`
    DECLARE @p uniqueidentifier=NEWID();
    INSERT commerce.products(id,name,category) VALUES(@p,'Mini hub','accessory');
    INSERT commerce.sellers(name) VALUES('Order Lab A'),('Order Lab B');
    INSERT commerce.warehouses(seller_id,code,name)
      SELECT id,'HUB',name FROM commerce.sellers WHERE name LIKE 'Order Lab %';
    INSERT commerce.skus(seller_id,product_id,code,price_khr)
      SELECT id,@p,'HUB-12',CASE WHEN name='Order Lab A' THEN 10000 ELSE 20000 END
      FROM commerce.sellers WHERE name LIKE 'Order Lab %';
    INSERT commerce.stock_positions(seller_id,warehouse_id,sku_id,on_hand)
      SELECT k.seller_id,w.id,k.id,1 FROM commerce.skus k JOIN commerce.warehouses w ON w.seller_id=k.seller_id
      WHERE k.product_id=@p;
    SELECT seller_id,id FROM commerce.skus WHERE product_id=@p ORDER BY price_khr;`)
  for (const sku of sellers) {
    await call('/cart/' + sku.id, 200, buyer, { previous: 0, quantity: 1 }, null, 'PUT')
  }
  const quote = await call('/checkout/quote', 200, buyer, {})
  const order = await call('/checkout', 200, buyer, { quoteId: quote.quote_id, recipient: 'Buyer',
    phone: '012345678', address: 'Street 123', city: 'Phnom Penh', method: 'cash_on_delivery' })
  const base = i => '/sellers/' + sellers[i].seller_id
  const path = i => base(i) + '/orders/' + order.order_id
  const details = async i => (await call(path(i), 200, staff))[0]
  const payment = async () => (await call('/orders/' + order.order_id + '/delivery', 200, buyer))[0].payment_status
  const change = (i, action, status = 200, note = '', amountKhr = null, key = randomUUID()) =>
    call(path(i) + '/actions', status, staff, { action, note, amountKhr }, key)
  const grant = (name, role) => query(`INSERT commerce.seller_roles(account_id,seller_id,role_name)
    SELECT a.id,s.id,'${role}' FROM commerce.accounts a CROSS JOIN commerce.sellers s
      WHERE s.name='Order Lab ${name}' AND a.email='shopper@example.test'`)
  await grant('A', 'inventory')
  await call(base(0) + '/orders', 403, staff)
  const deliveryPath = '/orders/' + order.order_id + '/delivery'
  const shipments = async () => (await call(deliveryPath, 200, buyer))[0].shipments
  const requestPath = i => '/orders/' + order.order_id + '/shipments/' + sellers[i].seller_id + '/window'
  const confirmPath = path(0) + '/window'
  const [first, second] = await shipments()
  const window = { version: 0, day: first.last_day, slot: 'evening' }
  await call(requestPath(0), 401, null, window)
  await call(requestPath(0), 403, staff, window)
  await call(confirmPath, 403, buyer, window)
  await call(confirmPath, 403, staff, window)
  await call(requestPath(0), 400, buyer, { ...window, day: '2027-02-29' })
  await call(requestPath(0), 400, buyer, { ...window, day: '2000-01-01' })
  await call(requestPath(0), 400, buyer, { ...window, day: '2099-01-01' })
  await call(requestPath(0), 400, buyer, { ...window, slot: 'any' })
  await call(requestPath(0), 400, buyer, { ...window, version: -1 })
  assert.equal((await call(requestPath(0), 200, buyer, window)).applied, 1)
  assert.equal((await call(requestPath(0), 200, buyer, window)).applied, 0)
  assert.equal((await shipments())[1].schedule_version, 0)
  await grant('A', 'fulfillment')
  await call(path(1), 403, staff)
  await change(1, 'accept', 403)
  const [row] = await call(base(0) + '/orders?stage=New&search=' + order.reference, 200, staff)
  assert.equal(row.recipient, undefined)
  const list = base(0) + '/orders?stage=New&search=' + order.reference
  assert.equal((await call(list + '&limit=1', 200, staff))[0].filtered_count, 1)
  assert.deepEqual(await call(list + '&limit=1&offset=1', 200, staff), [])
  await call(list + '&limit=101', 400, staff)
  await call(list + '&offset=-1', 400, staff)
  assert.equal(Number(row.total_khr), 18000)
  assert.equal((await details(0)).items.length, 1)
  await call(list + '&schedule=invalid', 400, staff)
  assert.equal((await call(list + '&schedule=requests', 200, staff))[0].requested_day, first.last_day)
  assert.equal((await details(0)).requested_slot, 'evening')
  await call(path(1) + '/window', 403, staff, window)
  await call(confirmPath, 409, staff, window)
  const confirmed = { ...window, version: 1 }
  assert.equal((await call(confirmPath, 200, staff, confirmed)).applied, 1)
  assert.equal((await call(confirmPath, 200, staff, confirmed)).applied, 0)
  assert.equal((await call('/notifications', 200, buyer)).filter(r =>
    r.order_id === order.order_id && r.kind === 'scheduled').length, 1)
  assert.deepEqual(await call(list + '&schedule=requests', 200, staff), [])
  assert.equal((await call(list + '&schedule=upcoming', 200, staff))[0].confirmed_slot, 'evening')
  await call(requestPath(0), 200, buyer, { ...window, version: 2, slot: 'morning' })
  const [changed] = await shipments()
  assert.equal(changed.confirmed_slot, 'evening')
  assert.equal(changed.requested_slot, 'morning')
  assert.equal(changed.schedule_version, 3)
  const raced = await Promise.all([
    call(requestPath(0), [200,409], buyer, { ...window, version: 3, slot: 'afternoon' }),
    call(confirmPath, [200,409], staff, { ...window, version: 3, slot: 'morning' }),
  ])
  assert.deepEqual(raced.sort(), [200,409])
  assert.equal((await details(0)).schedule_version, 4)
  await call(confirmPath, 200, staff, { ...window, version: 4, slot: 'morning' })
  await call(requestPath(1), 200, buyer, { ...window, day: second.first_day })
  assert.equal((await shipments())[0].confirmed_slot, 'morning')
  await change(0, 'pack', 409)
  const key = randomUUID()
  assert.equal((await change(0, 'accept', 200, '', null, key)).applied, 1)
  assert.equal((await change(0, 'accept', 200, '', null, key)).applied, 0)
  await change(0, 'pack', 409, '', null, key)
  await change(0, 'pack')
  await change(0, 'dispatch', 400)
  await change(0, 'dispatch', 200, 'SHIP-A')
  await change(0, 'dispatch', 409, 'SHIP-A')
  await call(requestPath(0), 409, buyer, { ...window, version: (await details(0)).schedule_version })
  await change(0, 'deliver')
  assert.equal((await details(0)).recipient, null)
  await change(0, 'collect', 403, 'Receipt A', 18000)
  await grant('A', 'manager')
  await change(0, 'collect', 409, 'Receipt A', 46000)
  await change(0, 'collect', 200, 'Receipt A', 18000)
  assert.equal(await payment(), 'pending')
  await grant('B', 'manager')
  assert.equal((await details(1)).stage, 'New')
  assert.equal((await details(1)).requested_day, second.first_day)
  await call(path(1) + '/window', 200, staff, { ...window, version: 1, day: second.first_day })
  assert.deepEqual((await shipments()).map(s => s.confirmed_slot), ['morning','evening'])
  for (const action of ['accept', 'pack', 'dispatch', 'deliver']) await change(1, action, 200, 'SHIP-B')
  await change(1, 'collect', 200, 'Receipt B', 28000)
  assert.equal(await payment(), 'paid')
  const [delivery] = await call('/orders/' + order.order_id + '/delivery', 200, buyer)
  assert.deepEqual(delivery.shipments.map(row => row.tracking), ['SHIP-A', 'SHIP-B'])
  assert.equal(delivery.shipments[0].note, undefined)
  for (const i of [0, 1]) {
    await change(i, 'return', 200, 'Received sealed')
    await change(i, 'refund', 200, 'Refund receipt', i ? 28000 : 18000)
    assert.equal((await details(i)).events.length, 7)
    assert.equal(await payment(), i ? 'refunded' : 'paid')
    const [stock] = await call(base(i) + '/inventory', 200, staff)
    assert.equal(stock.held, 1)
    assert.equal(stock.available, 0)
  }
  const [summary] = await call(base(0) + '/order-summary', 200, staff)
  assert.equal(summary.collected_khr, '18000')
  assert.equal(summary.refunded_khr, '18000')
  await query(`DELETE FROM commerce.seller_roles WHERE account_id=(
    SELECT id FROM commerce.accounts WHERE email='shopper@example.test')`)
  await call(path(0), 403, staff)
}
