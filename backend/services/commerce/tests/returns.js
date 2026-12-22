import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'

export async function returns(call, query, staff, buyer, sku, qrOrder, spending) {
  const base = '/sellers/' + sku.seller_id
  const lines = id => '/orders/' + id + '/returns'
  const queue = base + '/returns'
  const inventory = async () => (await query(
    `SELECT held,available FROM commerce.stock_positions WHERE sku_id='${sku.id}'`))[0]
  await call(queue, 403, buyer)
  await call(queue + '?state=bad', 400, staff)
  await call(lines(qrOrder), 403, staff)
  const [qr] = await call(lines(qrOrder), 200, buyer)
  assert.equal(qr.eligible, 1)
  await call(lines(qrOrder), 200, buyer, {
    lineId: qr.line_id, quantity: 1, revision: 0, reason: 'Incorrect colour',
  })
  const [request] = await call(queue + '?search=QR-LAB', 200, staff)
  const qrAction = base + '/orders/' + qrOrder + '/returns/' + request.return_id
  await call(qrAction, 200, staff, { action: 'decline', note: 'Please provide a product photo' })
  const [declined] = await call(lines(qrOrder), 200, buyer)
  assert.equal(declined.eligible, 1)
  assert.equal(declined.claims[0].decision, 'Please provide a product photo')
  assert.deepEqual(await call(queue, 200, staff), [])

  const before = await spending()
  await call('/cart/' + sku.id, 200, buyer, { previous: 0, quantity: 2 }, null, 'PUT')
  const quote = await call('/checkout/quote', 200, buyer, {})
  const { order_id: id } = await call('/checkout', 200, buyer, {
    quoteId: quote.quote_id, recipient: 'Buyer', phone: '012345678',
    address: 'Street 123', city: 'Phnom Penh', method: 'cash_on_delivery',
  })
  const path = base + '/orders/' + id
  const step = (action, status = 200) => call(path + '/actions', status, staff,
    { action, note: 'TEST', amountKhr: action === 'collect' ? 28000 : null }, randomUUID())
  for (const name of ['accept', 'pack', 'dispatch', 'deliver']) await step(name)
  assert.deepEqual(await call(lines(id), 200, buyer), [])
  await step('collect')
  const [line] = await call(lines(id), 200, buyer)
  assert.equal(line.eligible, 2)
  const data = { lineId: line.line_id, quantity: 1, revision: 0, reason: 'One damaged' }
  await call(lines(id), 409, buyer, { ...data, quantity: 3 })
  await call(lines(id), 403, buyer, { ...data, lineId: qr.line_id })
  const submit = () => call(lines(id), [200,409], buyer, data)
  assert.deepEqual((await Promise.all([submit(), submit()])).sort(), [200,409])
  assert.equal((await call(lines(id), 200, buyer))[0].eligible, 1)
  assert.equal((await call(path, 200, staff))[0].item_returns, true)
  await step('return', 409)
  const [row] = await call(queue + '?state=requested', 200, staff)
  assert.equal(row.amount_khr, '10000')
  const endpoint = path + '/returns/' + row.return_id
  const process = (action, status = 200, amountKhr = null) =>
    call(endpoint, status, staff, { action, note: 'RCPT-1', amountKhr })
  await call(endpoint, 403, buyer, { action: 'receive', note: 'Test' })
  await process('refund', 409, 10000)
  await process('receive')
  await process('receive', 409)
  assert.deepEqual(await inventory(), { held: 1, available: 0 })
  await assert.rejects(query(`UPDATE commerce.stock_positions SET held=0 WHERE sku_id='${sku.id}'`))
  await process('restock')
  assert.deepEqual(await inventory(), { held: 0, available: 1 })
  await process('refund', 409, 28000)
  await process('refund', 200, 10000)
  await process('refund', 409, 10000)
  assert.equal(await spending(), before + 18000n)
  for (const [prefix, user] of [['',buyer],[base,staff]]) {
    const [payment] = await call(prefix + '/payments?search=' + row.reference, 200, user)
    assert.equal(payment.amount_khr, '28000')
    assert.equal(payment.refunded_khr, '10000')
    assert.equal(payment.net_khr, '18000')
  }
  const [updated] = await call(lines(id), 200, buyer)
  assert.equal(updated.eligible, 1)
  assert.equal(updated.claims[0].state, 'refunded')
  assert.equal(updated.claims[0].receipt, undefined)
  assert.equal((await call(queue + '?state=refunded', 200, staff))[0].receipt, 'RCPT-1')
  assert.ok((await call('/notifications', 200, buyer)).some(r => r.order_id === id && r.kind === 'item_refunded'))
}
