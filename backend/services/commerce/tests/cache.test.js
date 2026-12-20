import test from 'node:test'
import assert from 'node:assert/strict'
import { readInventory } from '../src/inventory/cache.js'

function fixture() {
  const values = new Map()
  let loads = 0
  return {
    cache: { isReady: true, get: k => values.get(k) ?? null, set: (k,v) => values.set(k,v) },
    seller: 'shop', filters: {}, revision: () => 'version1', load: async () => [{ available: ++loads }],
  }
}

test('same scope hits, filters and sellers stay isolated', async () => {
  const f = fixture()
  const first = await readInventory(f)
  assert.deepEqual(await readInventory(f), first)
  assert.notDeepEqual(await readInventory({ ...f, seller: 'other' }), first)
  assert.notDeepEqual(await readInventory({ ...f, filters: { status: 'Incoming' } }), first)
})

test('revoked access never reads a previously cached result', async () => {
  const f = fixture()
  await readInventory(f)
  f.revision = async () => { throw Error('denied') }
  await assert.rejects(readInventory(f), /denied/)
})

test('delayed fills cannot replace a newer revision', async () => {
  const f = fixture()
  let release
  const delayed = new Promise(resolve => { release = resolve })
  const stale = readInventory({ ...f, load: () => delayed })
  f.revision = () => 'version2'
  const latest = await readInventory(f)
  release([{ available: 99 }])
  await stale
  assert.deepEqual(await readInventory(f), latest)
})

test('cache outage and malformed JSON fall back to SQL, SQL failures propagate', async () => {
  const f = fixture()
  f.cache.get = () => '{'
  f.cache.set = () => { throw Error('offline') }
  assert.deepEqual(await readInventory(f), [{ available: 1 }])
  f.cache.get = () => Promise.reject(Error('offline'))
  assert.deepEqual(await readInventory(f), [{ available: 2 }])
  f.cache.isReady = false
  assert.deepEqual(await readInventory(f), [{ available: 3 }])
  f.load = () => { throw Error('database error') }
  await assert.rejects(readInventory(f), /database error/)
})
