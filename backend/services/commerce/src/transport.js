import { timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { openCache, openDatabase } from './connection.js'

function reply(response, status, data) {
  response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  response.end(JSON.stringify(data))
}

// Internal HTTP only. Each process registers just its own allowlist.
export function createBridge(routes, secret) {
  if (typeof secret !== 'string' || !/^[A-Za-z0-9_-]{43,128}$/.test(secret)) {
    throw new Error('Missing or invalid service credential')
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
      if (!Object.hasOwn(routes, req.url)) return reply(res, 404, { error: 'Unknown operation' })
      return reply(res, 200, await routes[req.url](input))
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

export async function startService(name, store, routes, { port, cacheEnabled = false }) {
  const db = await openDatabase()
  const cache = cacheEnabled ? openCache(() => console.warn('Redis unavailable, using SQL Server')) : null
  const runtime = store(db, cache)
  let timer
  if (runtime.reconcile) {
    let running = false
    timer = setInterval(async () => {
      if (running) return
      running = true
      try { await runtime.reconcile() }
      catch { console.warn('Payment reconciliation delayed') }
      finally { running = false }
    }, 15000)
    timer.unref()
  }
  const server = createBridge({
    ...routes(runtime),
    '/internal/ready': async () => {
      await db.request().query('SELECT 1 AS ready')
      return { service: name }
    },
  }, process.env.SERVICE_SECRET ?? process.env.COMMERCE_SECRET)
  server.listen(Number(process.env.SERVICE_PORT ?? port), process.env.SERVICE_BIND ?? '127.0.0.1',
    () => console.log(name + ' listening on port ' + server.address().port))
  const stop = () => server.close(async () => {
    clearInterval(timer)
    if (cache?.isOpen) cache.destroy()
    await db.close()
  })
  process.once('SIGTERM', stop)
  process.once('SIGINT', stop)
}
