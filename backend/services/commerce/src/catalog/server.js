import { startService } from '../transport.js'
import { catalogStore } from './service.js'
import { catalogRoutes } from './routes.js'

await startService('catalog', catalogStore, catalogRoutes, { port: 8092 })
