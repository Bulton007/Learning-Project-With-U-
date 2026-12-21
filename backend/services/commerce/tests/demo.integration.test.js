import test from 'node:test'
import assert from 'node:assert/strict'
import { openDatabase } from '../src/connection.js'
import { catalogStore } from '../src/catalog/service.js'
import { seedDemo } from '../db/seed-demo.js'
import { DEMO_SELLER_ID, demoProducts } from '../db/demo-catalog.js'

test('demo listings are opt-in, paginated, stocked and safe to rerun', { timeout: 60000 }, async t => {
  assert.equal(process.env.SQL_DATABASE, 'ByteBayDemoTests', 'Use the isolated disposable demo test database')
  const db = await openDatabase()
  t.after(() => db.close())
  const query = async text => (await db.request().query(text)).recordset
  const service = catalogStore(db)
  const filter = { skuId: null, search: '', category: null, brand: null, sellerId: null,
    inStock: false, minimum: null, maximum: null, sort: 'name', offset: 0, limit: 12 }
  assert.deepEqual(await service.catalog(filter), [])
  await assert.rejects(seedDemo(db, 'missing@example.test'), { number: 51001 })
  assert.deepEqual(await service.catalog(filter), [])
  assert.deepEqual(await seedDemo(db), { created: demoProducts.length, total: demoProducts.length })
  const demo = { ...filter, sellerId: DEMO_SELLER_ID }
  const page = await service.catalog(demo)
  const next = await service.catalog({ ...demo, offset: 12 })
  assert.equal(page.length, 12)
  assert.equal(next.length, 6)
  assert.equal(Number(page[0].total), demoProducts.length)
  const desktops = await service.catalog({ ...demo, category: 'desktop' })
  assert.equal(desktops.length, 2)
  assert.ok(desktops.every(row => Number(row.available) > 0))
  const [before] = await query('SELECT COUNT(*) AS n FROM commerce.stock_movements')
  assert.deepEqual(await seedDemo(db), { created: 0, total: demoProducts.length })
  const [after] = await query('SELECT COUNT(*) AS n FROM commerce.stock_movements')
  assert.deepEqual(after, before)
  assert.deepEqual(await service.catalog(demo), page)
})
