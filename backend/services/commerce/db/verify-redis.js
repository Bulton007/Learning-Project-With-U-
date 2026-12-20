import { createClient } from 'redis'

// Unlike the long-lived commerce cache, the installer must wait for readiness
// and stop on connection failure, including failed authentication.
export async function verifyRedis(port, password) {
  const cache = createClient({
    password, disableOfflineQueue: true,
    socket: { host: '127.0.0.1', port, connectTimeout: 4000, reconnectStrategy: false },
  })
  cache.on('error', () => {}) // connect and ping surface failures to the caller.
  let timer
  try {
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Timed out checking local Redis.')), 8000)
    })
    const verify = async () => {
      await cache.connect()
      if (await cache.ping() !== 'PONG') throw new Error('Redis did not respond.')
    }
    await Promise.race([verify(), timeout])
  } finally {
    clearTimeout(timer)
    if (cache.isOpen) cache.destroy()
  }
}
