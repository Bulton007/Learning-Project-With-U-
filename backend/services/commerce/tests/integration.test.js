import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { once } from 'node:events'
import { openDatabase, openCache } from '../src/connection.js'
import { commerce } from '../src/commerce.js'
import { seedDemo } from '../db/seed-demo.js'
import { DEMO_SELLER_ID, demoProducts } from '../db/demo-catalog.js'

test('commerce against disposable SQL Server and Redis', { timeout: 60000 }, async t => {
  assert.equal(process.env.SQL_DATABASE, 'ByteBayTests', 'Use the disposable Compose test project')
  const db = await openDatabase()
  t.after(() => db.close())
  const redis = openCache()
  assert.ok(redis)
  t.after(() => { if (redis.isOpen) redis.destroy() })
  if (!redis.isReady) await once(redis, 'ready', { signal: AbortSignal.timeout(5000) })
  const query = async text => (await db.request().batch(text)).recordset
  const [fixture] = await query(await readFile(new URL('./fixtures.sql', import.meta.url), 'utf8'))
  const { staffId, buyerId, sellerId, positionId, mouseId, lineId, purchaseId, firstId, secondId } = fixture
  const service = commerce(db, redis)
  const inventory = () => service.inventory(staffId, sellerId, { search: 'nb-14' })
  const event = (units, fields = {}) => ({ eventId: randomUUID(), positionId, units, reason: 'test', ...fields })
  const move = (kind, units, fields) => service.post(staffId, kind, [event(units, fields)])
  const ordered = { orderLineId: lineId }
  const receipt = event(3, { purchaseLineId: purchaseId })

  await t.test('migrations are repeatable and the service role has no table writes', async () => {
    assert.equal((await query('SELECT * FROM commerce.schema_migrations')).length, 14)
    const [rights] = await query(`
      EXECUTE AS USER = 'test_writer';
      SELECT ISNULL(HAS_PERMS_BY_NAME('commerce.stock_positions','OBJECT','UPDATE'),0) AS directWrite,
        HAS_PERMS_BY_NAME('commerce.PostStockMovements','OBJECT','EXECUTE') AS canPost;
      REVERT;`)
    assert.equal(rights.directWrite, 0)
    assert.equal(rights.canPost, 1)
    await assert.rejects(query(`INSERT commerce.stock_positions(seller_id,warehouse_id,sku_id)
      SELECT w.seller_id,w.id,s.id FROM commerce.warehouses w JOIN commerce.skus s
      ON w.seller_id <> s.seller_id`), { number: 547 })
  })

  await t.test('cache fill, hit, denied access and invalidation after partial receipt', async () => {
    const [before] = await inventory()
    assert.equal(Number(before.incoming), 24)
    const [warehouse] = await service.summary(staffId, sellerId)
    assert.equal(Number(warehouse.incoming), 24)
    assert.equal(Number(warehouse.available), 0)
    await assert.rejects(service.summary(staffId, fixture.otherId), { number: 51003 })
    await assert.rejects(service.summary(buyerId, sellerId), { number: 51003 })
    assert.equal(before.status, 'Out of stock')
    const keys = await redis.keys('bytebay:inventory:*')
    assert.equal(keys.length, 1)
    assert.ok(await redis.ttl(keys[0]) > 0)
    const hits = async () => Number((await redis.info('stats')).match(/keyspace_hits:(\d+)/)[1])
    const prior = await hits()
    assert.deepEqual(await inventory(), [before])
    assert.ok(await hits() > prior)
    await query("UPDATE commerce.accounts SET disabled_at = SYSUTCDATETIME() WHERE email='staff@example.test'")
    try {
      await assert.rejects(inventory(), { number: 51003 })
    } finally {
      await query("UPDATE commerce.accounts SET disabled_at = NULL WHERE email='staff@example.test'")
    }
    await assert.rejects(service.inventory(buyerId, sellerId, { search: 'nb-14' }), { number: 51003 })
    await assert.rejects(service.inventory(staffId, fixture.otherId), { number: 51003 })
    await assert.rejects(service.post(buyerId, 'receive', [receipt]), { number: 51003 })
    assert.equal(await service.post(staffId, 'receive', [receipt]), 1)
    assert.equal(await service.post(staffId, 'receive', [receipt]), 0)
    await assert.rejects(service.post(staffId, 'receive', [{ ...receipt, units: 1 }]), { number: 51004 })
    const [after] = await inventory()
    assert.equal(after.available, 3)
    assert.equal(after.status, 'Low stock')
    assert.equal(Number(after.incoming), 21)
    assert.equal((await service.incoming(staffId, sellerId))[0].outstanding, 21)
    await assert.rejects(move('receive', 22, { purchaseLineId: purchaseId }), { number: 547 })
    await move('cancel_incoming', 21, { purchaseLineId: purchaseId })
    assert.equal((await inventory())[0].next_arrival, null)
  })

  await t.test('unavailable component rolls back every line', async () => {
    await assert.rejects(service.post(buyerId, 'reserve', [
      event(1, ordered), event(1, { positionId: mouseId, orderLineId: firstId }),
    ]), { number: 547 })
    assert.equal((await inventory())[0].reserved, 0)
    assert.equal((await query("SELECT * FROM commerce.stock_movements WHERE kind='reserve'")).length, 0)
  })

  await t.test('holds, cancellation, dispatch, delivery, return and inspection', async () => {
    await move('hold', 1)
    await assert.rejects(move('reserve', 3, ordered), { number: 547 })
    await move('clear_hold', 1)
    await service.post(buyerId, 'reserve', [event(3, ordered)])
    const status = async () => (await service.orders(buyerId)).find(o => o.reference === 'BB-7291').status
    assert.equal(await status(), 'Preparing')
    await move('cancel', 1, ordered)
    await assert.rejects(move('dispatch', 3, ordered), { number: 547 })
    await move('dispatch', 2, ordered)
    assert.equal((await inventory())[0].on_hand, 1)
    await assert.rejects(move('return', 1, ordered), { number: 547 })
    assert.equal(await status(), 'In transit')
    await move('deliver', 1, ordered)
    assert.equal(await status(), 'Partially delivered')
    await move('deliver', 1, ordered)
    assert.equal(await status(), 'Delivered')
    await move('return', 2, ordered)
    const [returned] = await inventory()
    assert.equal(returned.held, 2)
    assert.equal(returned.available, 1)
    await move('clear_hold', 2)
    await assert.rejects(query('DELETE FROM commerce.stock_movements'), { number: 51000 })
  })

  await t.test('only one buyer reservation can take the last unit', async () => {
    await move('adjust_in', 1, { positionId: mouseId })
    const results = await Promise.allSettled([firstId, secondId].map(orderLineId =>
      service.post(buyerId, 'reserve', [event(1, { positionId: mouseId, orderLineId })])))
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1)
    assert.equal(results.find(r => r.status === 'rejected').reason.number, 547)
    const [row] = await service.inventory(staffId, sellerId, { search: 'mouse' })
    const [count] = await query("SELECT COUNT(*) AS winners FROM commerce.stock_movements WHERE kind='reserve' AND position_id IN (SELECT position_id FROM commerce.inventory_dashboard WHERE sku='MS-02')")
    assert.equal(count.winners, 1)
    assert.equal(row.reserved, 1)
    assert.equal(row.available, 0)
  })

  await t.test('own orders, price snapshots and duplicate settlement protection', async () => {
    await query("UPDATE commerce.skus SET price_khr = 3500000 WHERE code = 'NB-14'")
    const order = (await service.orders(buyerId)).find(o => o.reference === 'BB-7291')
    assert.equal(Number(order.total_khr), 9608000)
    assert.equal(order.items[0].returned, 2)
    assert.equal((await service.orders(staffId)).length, 0)
    const payment = ref => query(`INSERT commerce.payments(order_id,method,reference,amount_khr,status)
      SELECT id,'khqr','${ref}',9608000,'paid' FROM commerce.orders WHERE reference='BB-7291'`)
    await payment('payment1')
    await assert.rejects(payment('payment2'), { number: 2601 })
    const webhook = "INSERT commerce.payment_events(method,event_id,payment_id,event_type) SELECT method,'event1',id,'settled' FROM commerce.payments"
    await query(webhook)
    await assert.rejects(query(webhook), { number: 2627 })
  })

  await t.test('Redis offline falls back to current authorized SQL results', async () => {
    redis.destroy()
    assert.equal((await inventory())[0].available, 3)
    await assert.rejects(service.inventory(buyerId, sellerId), { number: 51003 })
  })
  await t.test('demo listings are opt-in, paginated, stocked and safe to rerun', async () => {
    const first = await seedDemo(db)
    assert.deepEqual(first, { created: demoProducts.length, total: demoProducts.length })
    const filter = { skuId: null, search: '', category: null, brand: null, sellerId: DEMO_SELLER_ID,
      inStock: false, minimum: null, maximum: null, sort: 'name', offset: 0, limit: 12 }
    const page = await service.catalog(filter)
    const next = await service.catalog({ ...filter, offset: 12 })
    assert.equal(page.length, 12)
    assert.equal(next.length, 6)
    assert.equal(Number(page[0].total), demoProducts.length)
    const desktops = await service.catalog({ ...filter, category: 'desktop' })
    assert.equal(desktops.length, 2)
    assert.ok(desktops.every(row => Number(row.available) > 0))
    const [before] = await query("SELECT COUNT(*) AS n FROM commerce.stock_movements")
    assert.deepEqual(await seedDemo(db), { created: 0, total: demoProducts.length })
    const [after] = await query("SELECT COUNT(*) AS n FROM commerce.stock_movements")
    assert.deepEqual(after, before)
    assert.deepEqual(await service.catalog(filter), page)
  })

})
