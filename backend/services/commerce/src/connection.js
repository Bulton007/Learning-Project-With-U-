import sql from 'mssql'
import { createClient } from 'redis'

export async function openDatabase(database = process.env.SQL_DATABASE || 'ByteBay') {
  const { SQL_USER, SQL_PASSWORD, SQL_HOST = '127.0.0.1', SQL_PORT = '1433' } = process.env
  if (!SQL_USER || !SQL_PASSWORD) throw new Error('Set SQL_USER and SQL_PASSWORD')
  return new sql.ConnectionPool({
    user: SQL_USER, password: SQL_PASSWORD, server: SQL_HOST, port: Number(SQL_PORT),
    database, options: {
      encrypt: true, trustServerCertificate: process.env.SQL_TRUST_LOCAL_CERT === 'true',
      enableArithAbort: true,
    },
  }).connect()
}

// Startup and stock writes do not depend on the cache. A disconnected client
// skips reads and reconnects in the background.
export function openCache(onError = () => {}) {
  if (!process.env.REDIS_URL) return null
  const client = createClient({
    url: process.env.REDIS_URL,
    password: process.env.REDIS_PASSWORD,
    disableOfflineQueue: true,
    socket: { connectTimeout: 1500 },
  })
  client.on('error', onError)
  client.connect().catch(onError)
  return client
}
