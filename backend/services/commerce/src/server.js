import { timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { openCache, openDatabase } from './connection.js'
import { commerce } from './inventory/service.js'

function reply(response, status, data) {
  response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  response.end(JSON.stringify(data))
}

// Private bridge for the co-located Spring API. No browser routes.
export function createBridge(store, secret) {
  if (typeof secret !== 'string' || !/^[A-Za-z0-9_-]{43,128}$/.test(secret)) {
    throw new Error('Missing or invalid COMMERCE_SECRET')
  }
  const expected = Buffer.from('Bearer ' + secret)
  return createServer({ requestTimeout: 8000, headersTimeout: 5000 }, async (req, res) => {
    const auth = Buffer.from(req.headers.authorization ?? '')
    if (auth.length !== expected.length || !timingSafeEqual(auth, expected)) {
      return reply(res, 401, { error: 'Unauthorized' })
    }
    if (req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json')) {
      return reply(res, 400, { error: 'JSON POST required' })
    }
    try {
      let body = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        body += chunk
        if (body.length > 65536) return reply(res, 413, { error: 'Body too large' })
      }
      const input = JSON.parse(body)
      const { actorId, sellerId, warehouse, status, search, limit, offset, through, view } = input
      switch (req.url) {
        case '/internal/seller-orders':
          return reply(res, 200, await store.sellerOrders(actorId, sellerId, input))
        case '/internal/seller-order-action':
          return reply(res, 200, await store.sellerOrderAction(actorId, sellerId, input))
        case '/internal/checkout':
          return reply(res, 200, await store.checkout(actorId, input))
        case '/internal/delivery':
          return reply(res, 200, await store.delivery(actorId, input))
        case '/internal/catalog':
          return reply(res, 200, await store.catalog(input))
        case '/internal/catalog-options':
          return reply(res, 200, await store.catalogOptions())
        case '/internal/shopping-list':
          return reply(res, 200, await store.shoppingList(actorId, input.list))
        case '/internal/shopping-item':
          return reply(res, 200, await store.setShoppingItem(actorId, input))
        case '/internal/administration':
          return reply(res, 200, await store.administration(actorId, sellerId, input))
        case '/internal/command':
          return reply(res, 200, await store.command(actorId, sellerId, input))
        case '/internal/orders':
          return reply(res, 200, await store.orders(actorId, offset, view))
        case '/internal/saved-items':
          return reply(res, 200, await store.savedItems(actorId))
        case '/internal/stock-summary':
          return reply(res, 200, await store.summary(actorId, sellerId))
        case '/internal/inventory':
          return reply(res, 200, await store.inventory(actorId, sellerId,
            { warehouse, status, search, limit, offset }))
        case '/internal/incoming':
          return reply(res, 200, await store.incoming(actorId, sellerId, through == null ? null : new Date(through)))
        default:
          return reply(res, 404, { error: 'Unknown operation' })
      }
    } catch (err) {
      if (err.number === 51003) return reply(res, 403, { error: 'Forbidden' })
      if ([51004, 547, 2601, 2627, 8115].includes(err.number)) {
        return reply(res, 409, { error: 'Conflict' })
      }
      if (err.number === 51001 || err instanceof TypeError || err instanceof RangeError || err instanceof SyntaxError) {
        return reply(res, 400, { error: 'Invalid request' })
      }
      return reply(res, 503, { error: 'Commerce unavailable' })
    }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = await openDatabase()
  const cache = openCache(() => console.warn('Redis unavailable, using SQL Server'))
  const server = createBridge(commerce(db, cache), process.env.COMMERCE_SECRET)
  server.listen(Number(process.env.COMMERCE_PORT ?? 8091), '127.0.0.1',
    () => console.log('Commerce listening on loopback'))
  const stop = () => server.close(async () => {
    if (cache?.isOpen) cache.destroy()
    await db.close()
  })
  process.once('SIGTERM', stop)
  process.once('SIGINT', stop)
}
