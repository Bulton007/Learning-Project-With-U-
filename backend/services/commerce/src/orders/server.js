import { startService } from '../transport.js'
import { ordersStore } from './service.js'
import { ordersRoutes } from './routes.js'

await startService('orders', ordersStore, ordersRoutes, { port: 8093 })
