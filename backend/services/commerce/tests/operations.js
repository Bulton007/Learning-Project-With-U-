import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

// Run against the disposable database and restricted service identities.
export async function operations(call, query, token, otherSeller) {
  const [seller] = await query(`INSERT commerce.sellers(name) OUTPUT inserted.id VALUES ('Ops Lab')`)
  const base = '/sellers/' + seller.id
  const get = (path, status = 200) => call(base + path, status, token)
  const write = (path, body, status = 200, key = randomUUID(), method = 'POST') =>
    call(base + path, status, token, body, key, method)
  const warehouse = { name: 'Store room', code: 'SR1' }
  await write('/warehouses', warehouse, 403)
  await query(`INSERT commerce.seller_roles(seller_id,account_id,role_name)
    SELECT s.id,a.id,'manager' FROM commerce.accounts a CROSS JOIN commerce.sellers s
    WHERE a.email='shopper@example.test' AND s.name='Ops Lab'`)
  const { id: warehouseId } = await write('/warehouses', warehouse)
  const { id: second } = await write('/warehouses', { name: 'Workshop', code: 'SR2' })
  const draft = { name: 'Studio headset', category: 'accessory', brand: 'Studio',
    priceKhr: 59000, warrantyMonths: 12, imageUrl: 'https://example.test/headset.webp',
    specs: { color: 'Graphite' }, active: true }
  const product = { ...draft, warehouseId, code: 'HEAD-01', reorderPoint: 2 }
  await write('/products', { ...product, priceKhr: -1 }, 400)
  await write('/products', { ...product, priceKhr: 5.75 }, 400)
  await write('/products', { ...product, actorId: randomUUID() }, 400)
  const key = randomUUID()
  const { id: sku } = await write('/products', product, 200, key)
  assert.equal((await write('/products', product, 200, key)).applied, 0)
  await write('/products', { ...product, name: 'Changed' }, 409, key)
  await write('/products', product, 409)
  const detail = '/products/' + sku
  const [item] = await get(detail)
  assert.equal(item.specs.color, 'Graphite')
  assert.equal(item.image_url, product.imageUrl)
  const [row] = await get('/inventory')
  assert.equal(row.available, 0)
  await write(detail + '/positions', { warehouseId: second, reorderPoint: 1 })
  assert.equal((await get('/inventory')).length, 2)
  const supplier = { name: 'Accessories depot', contact: 'Office', active: true }
  const { id: supplierId } = await write('/suppliers', supplier)
  const [vendor] = await get('/suppliers')
  await write('/suppliers/' + supplierId, { ...supplier, contact: 'Purchasing', version: vendor.edit_version },
    200, randomUUID(), 'PUT')
  await write('/suppliers', { name: 'Inactive depot', contact: 'Office', active: false })
  const vendorFirst = await get('/suppliers?limit=1')
  const vendorSecond = await get('/suppliers?limit=1&offset=1')
  assert.equal(vendorFirst[0].total, 2)
  assert.equal(vendorSecond[0].total, 2)
  assert.notEqual(vendorFirst[0].id, vendorSecond[0].id)
  assert.equal((await get('/suppliers?search=depot&activeOnly=true&limit=1'))[0].total, 1)
  assert.deepEqual(await get('/suppliers?activeOnly=true&offset=1&limit=1'), [])
  for (const path of ['/suppliers', '/purchase-orders', '/incoming', '/history']) {
    await get(path + '?limit=0', 400)
    await get(path + '?limit=101', 400)
    await get(path + '?offset=-1', 400)
  }
  const positionId = row.position_id
  const purchase = { reference: 'OPS-1', warehouseId, supplierId, expectedOn: '2027-02-20',
    lines: [{ positionId, units: 6, unitCostKhr: 34000 }] }
  await write('/purchase-orders', { ...purchase, warehouseId: second }, 409)
  await write('/purchase-orders', purchase)
  await write('/purchase-orders', purchase, 409)
  const [line] = await get('/purchase-orders')
  assert.equal(line.outstanding, 6)
  assert.equal((await get('/purchase-orders?limit=1'))[0].total, 1)
  assert.deepEqual(await get('/purchase-orders?limit=1&offset=1'), [])
  const incoming = await get('/incoming?limit=1&positionId=' + positionId)
  assert.equal(incoming[0].purchase_line_id, line.purchase_line_id)
  assert.equal(incoming[0].total, 1)
  assert.deepEqual(await get('/incoming?limit=1&offset=1&positionId=' + positionId), [])
  assert.deepEqual(await get('/incoming?positionId=' + randomUUID()), [])
  const receipt = { positionId, kind: 'receive', purchaseLineId: line.purchase_line_id, units: 4, reason: 'First shipment' }
  const event = randomUUID()
  await write('/stock-movements', receipt, 200, event)
  assert.equal((await write('/stock-movements', receipt, 200, event)).applied, 0)
  await write('/stock-movements', receipt, 409)
  assert.equal((await get('/purchase-orders'))[0].outstanding, 2)
  await write('/stock-movements', { ...receipt, units: 2, kind: 'cancel_incoming' })
  const movement = { positionId, kind: 'hold', units: 2, reason: 'Inspection' }
  await write('/stock-movements', { ...movement, units: 1.5 }, 400)
  await write('/stock-movements', movement)
  await write('/stock-movements', { ...movement, kind: 'adjust_out', units: 3 }, 409)
  await write('/stock-movements', { ...movement, kind: 'dispatch' }, 400)
  await write('/stock-movements', { ...movement, kind: 'clear_hold' })
  await write('/stock-movements', { ...movement, kind: 'adjust_out' })
  assert.equal((await get('/inventory?warehouse=' + warehouseId))[0].available, 2)
  assert.equal((await get('/history?positionId=' + positionId)).length, 5)
  const historyFirst = await get('/history?limit=1&positionId=' + positionId)
  const historySecond = await get('/history?limit=1&offset=1&positionId=' + positionId)
  assert.equal(historyFirst[0].total, 5)
  assert.equal(historySecond[0].total, 5)
  assert.notEqual(historyFirst[0].event_id, historySecond[0].event_id)
  const threshold = '/positions/' + positionId + '/reorder-point'
  const request = randomUUID()
  const update = { previous: 2, reorderPoint: 1 }
  await write(threshold, update, 200, request, 'PUT')
  assert.equal((await write(threshold, update, 200, request, 'PUT')).applied, 0)
  await write(threshold, { ...update, reorderPoint: 3 }, 409, randomUUID(), 'PUT')
  const [changed] = await get('/inventory?warehouse=' + warehouseId)
  assert.equal(changed.reorder_point, 1)
  assert.equal(changed.status, 'In stock')
  assert.equal(changed.available, 2)
  const edit = { ...draft, active: false, version: item.edit_version }
  await write(detail, edit, 200, randomUUID(), 'PUT')
  await write(detail, edit, 409, randomUUID(), 'PUT')
  assert.equal((await get('/inventory'))[0].active, false)
  assert.ok((await get('/history')).some(e => e.kind === 'product_update'))
  // This actor has inventory access to another seller, but no catalog rights there.
  await call(otherSeller + '/stock-movements', 403, token, movement, randomUUID())
  await call(otherSeller + '/products', 403, token, product, randomUUID())
  await query(`DELETE FROM commerce.seller_roles WHERE seller_id=(SELECT id FROM commerce.sellers WHERE name='Ops Lab')`)
  await get('/history', 403)
  await write('/stock-movements', receipt, 403, event)
}
