import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { catalogStore } from '../../backend/services/commerce/src/catalog/service.js'
import { catalogRoutes } from '../../backend/services/commerce/src/catalog/routes.js'
import { inventoryStore } from '../../backend/services/commerce/src/inventory/service.js'
import { inventoryRoutes } from '../../backend/services/commerce/src/inventory/routes.js'
import { ordersStore } from '../../backend/services/commerce/src/orders/service.js'
import { ordersRoutes } from '../../backend/services/commerce/src/orders/routes.js'

const actorId = randomUUID(), sellerId = randomUUID(), positionId = randomUUID()

function serviceRoutes() {
  const calls = []
  const pool = {
    request() {
      const parameters = {}
      return {
        input(name, type, value) { parameters[name] = value; return this },
        async execute(procedure) {
          calls.push({ procedure, parameters })
          return { recordset: [] }
        },
      }
    },
  }
  const routes = { ...catalogRoutes(catalogStore(pool)), ...inventoryRoutes(inventoryStore(pool)), ...ordersRoutes(ordersStore(pool, null)) }
  return { routes, calls }
}

const pages = [
  ['/internal/saved-items', 'GetSavedItems', {}, 8],
  ['/internal/payments', 'PaymentHistory', { state: 'all', search: '' }, 20],
  ['/internal/orders', 'GetCustomerOrders', { view: 'Returns' }, 25],
  ['/internal/seller-orders', 'ReadSellerOrders', { stage: 'New', search: '', summary: false }, 20],
  ['/internal/administration', 'ReadAdministration', { resource: 'suppliers', search: 'depot', activeOnly: true }, 25],
  ['/internal/administration', 'ReadAdministration', { resource: 'purchases' }, 25],
  ['/internal/administration', 'ReadAdministration', { resource: 'history', targetId: positionId }, 25],
  ['/internal/incoming', 'GetIncoming', { positionId, through: '2027-01-01' }, 25],
]

for (const [path, procedure, fields, defaultLimit] of pages) {
  test(procedure + ' ' + (fields.resource || '') + ' forwards bounded pagination to SQL', async () => {
    const { routes, calls } = serviceRoutes()
    const input = { actorId, sellerId, ...fields }
    const route = routes[path]
    assert.deepEqual(await route(input), [])
    assert.equal(calls[0].procedure, 'commerce.' + procedure)
    assert.equal(calls[0].parameters.offset, 0)
    assert.equal(calls[0].parameters.limit, defaultLimit)
    await route({ ...input, offset: 50, limit: 100 })
    assert.equal(calls[1].parameters.offset, 50)
    assert.equal(calls[1].parameters.limit, 100)
    assert.equal(calls[1].parameters.actor_id, actorId)
    if (fields.positionId) assert.equal(calls[1].parameters.position_id, positionId)
    if (fields.activeOnly) {
      assert.equal(calls[1].parameters.active_only, true)
      assert.equal(calls[1].parameters.search, 'depot')
    }
    for (const invalid of [{ offset: -1 }, { limit: 0 }, { limit: 101 }, { limit: 1.5 }, { limit: null }, { offset: 2147483648 }]) {
      await assert.rejects(route({ ...input, ...invalid }), RangeError)
    }
    assert.equal(calls.length, 2)
  })
}
