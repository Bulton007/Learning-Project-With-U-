import { startService } from '../transport.js'
import { inventoryStore } from './service.js'
import { inventoryRoutes } from './routes.js'

await startService('inventory', inventoryStore, inventoryRoutes, { port: 8091, cacheEnabled: true })
