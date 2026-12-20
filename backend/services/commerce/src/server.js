import { startService } from './transport.js'
import { commerce } from './commerce.js'
import { catalogRoutes } from './catalog/routes.js'
import { inventoryRoutes } from './inventory/routes.js'
import { ordersRoutes } from './orders/routes.js'

// Compatibility entry point for manual two-process installations.
await startService('commerce', commerce, store => ({
  ...catalogRoutes(store), ...inventoryRoutes(store), ...ordersRoutes(store),
}), { port: process.env.COMMERCE_PORT ?? 8091, cacheEnabled: true })
