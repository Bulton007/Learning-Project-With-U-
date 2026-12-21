import { startService } from '../transport.js'
import { ordersStore } from './service.js'
import { ordersRoutes } from './routes.js'

await startService('orders', db => ordersStore(db), ordersRoutes, { port: 8093 })
