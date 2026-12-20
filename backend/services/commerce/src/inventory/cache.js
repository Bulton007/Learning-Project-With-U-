import { createHash } from 'node:crypto'

async function bestEffort(command) {
  let timer
  try {
    return await Promise.race([
      command(),
      new Promise(resolve => { timer = setTimeout(resolve, 150) }),
    ])
  } catch {
    return undefined
  } finally {
    clearTimeout(timer)
  }
}

// SQL always authorizes the read. Each transaction that changes data rotates
// the revision, so a delayed fill can only populate an obsolete key.
export async function readInventory({ cache, seller, filters, revision, load }) {
  if (!cache?.isReady) return load()
  const version = await revision()
  if (!version) throw new Error('Missing inventory revision')
  const suffix = createHash('sha256').update(JSON.stringify(filters)).digest('hex')
  const key = ['bytebay', 'inventory', 'v1', seller, version, suffix].join(':')
  const raw = await bestEffort(() => cache.get(key))
  if (raw) {
    try {
      const rows = JSON.parse(raw)
      if (Array.isArray(rows)) return rows
    } catch { /* Replace corrupt entries with a database read. */ }
  }
  const rows = await load()
  if (raw !== undefined) {
    await bestEffort(() => cache.set(key, JSON.stringify(rows), { EX: 30 }))
  }
  return rows
}
