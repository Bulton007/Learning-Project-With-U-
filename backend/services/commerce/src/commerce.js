// Adapter for the original native launcher and low-level ledger tests.
import { catalogStore } from './catalog/service.js'
import { inventoryStore } from './inventory/service.js'
import { ordersStore } from './orders/service.js'

export function commerce(pool, cache) {
  return { ...catalogStore(pool), ...inventoryStore(pool, cache), ...ordersStore(pool) }
}
