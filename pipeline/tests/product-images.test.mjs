import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { commonsFilePath, commonsImage, commonsUrl, createImageResolver, httpsImage, imageKind, keyboardTone, mediaFiles } from '../../web/src/features/catalog/images.js'

const thumb = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/example.jpg/640px-example.jpg'
const payload = { query: { pages: [{ imageinfo: [{ thumburl: thumb + '?tracking=1' }] }] } }

test('recognize common hardware and retain explicit category previews', () => {
  assert.equal(imageKind({ category: 'accessory', name: 'Orbit 75' }), 'keyboard')
  assert.equal(imageKind({ category: 'accessory', name: 'Arc Mouse' }), 'mouse')
  assert.equal(imageKind({ category: 'accessory', name: 'Gaming mouse pad' }), 'accessory')
  assert.equal(imageKind({ category: 'accessory', name: 'USB-C Hub' }), 'hub')
  assert.equal(imageKind({ category: 'laptop', name: 'Nova GPU powered laptop' }), 'laptop')
  assert.equal(imageKind({ category: 'component', name: 'Aurora RTX 5070' }), 'gpu')
  assert.equal(imageKind({ category: 'component', name: 'Core DDR5 Kit' }), 'ram')
  assert.equal(imageKind({ category: 'component', name: 'Ryzen 7 7700' }), 'cpu')
  assert.equal(imageKind({ category: 'component', name: 'NVMe SSD 1 TB' }), 'storage')
  assert.equal(imageKind({ category: 'component', name: 'B650 motherboard' }), 'motherboard')
  assert.equal(imageKind({ category: 'furniture', name: 'Gaming chair' }), 'chair')
  assert.equal(imageKind({ category: 'furniture', name: 'Desk' }), 'desk')
  assert.equal(commonsUrl('keyboard'), null)
  assert.equal(keyboardTone({ name: 'Orbit Noir' }), 1)
  assert.equal(keyboardTone({ name: 'Orbit 75 Peach cream' }), 2)
})

test('provider uses a fixed public file name, safe URLs and no tracking query', () => {
  const request = new URL(commonsUrl('mouse'))
  assert.equal(request.hostname, 'commons.wikimedia.org')
  assert.equal(request.searchParams.get('titles'), 'File:ComputerMouseCloseup.jpg')
  assert.equal(request.searchParams.get('origin'), '*')
  assert.equal(request.searchParams.get('iiurlwidth'), '500')
  const redirect = { query: { pages: [{ imageinfo: [{ thumburl: 'https://commons.wikimedia.org/wiki/Special:FilePath/ComputerMouseCloseup.jpg?width=500' }] }] } }
  assert.equal(commonsImage(redirect, 'mouse'), commonsFilePath('mouse'))
  assert.equal(new URL(commonsFilePath('mouse')).searchParams.get('width'), '500')
  assert.equal(commonsFilePath('unknown'), null)
  assert.equal(commonsImage(redirect, 'unknown'), null)
  assert.equal(commonsImage({ query: { pages: [{ imageinfo: [{ url: thumb, width: 300, size: 20000 }] }] } }), thumb)
  assert.equal(commonsImage({ query: { pages: [{ imageinfo: [{ url: thumb, width: 3000, size: 20000 }] }] } }), null)
  assert.equal(commonsImage(payload), thumb)
  assert.equal(commonsImage({ query: { pages: [] } }), null)
  assert.equal(commonsImage({ query: { pages: [{ imageinfo: [{ thumburl: 'https://bad.test/x.jpg' }] }] } }), null)
  assert.equal(httpsImage('http://example.com/picture'), null)
  assert.equal(httpsImage('https://someone:password@example.com/x'), null)
  assert.equal(httpsImage('https://example.com/product.jpg'), 'https://example.com/product.jpg')
})

test('coalesce identical lookups, retain successes and cool down on failure', async () => {
  let calls = 0, clock = 0, fail = false
  const resolve = createImageResolver(async (url, options) => {
    calls++
    assert.equal(options.credentials, 'omit')
    return { ok: !fail, json: async () => payload }
  }, () => clock)
  const one = resolve('mouse')
  assert.equal(resolve('mouse'), one)
  assert.equal(await one, thumb)
  assert.equal(await resolve('mouse'), thumb)
  assert.equal(calls, 1)
  fail = true
  assert.equal(await resolve('laptop'), null)
  assert.equal(await resolve('laptop'), null)
  assert.equal(calls, 2)
  clock += 120001
  fail = false
  assert.equal(await resolve('laptop'), thumb)
  assert.equal(calls, 3)
})

test('Flutter and web use the same curated Commons files and bundled keyboard art', () => {
  const dart = readFileSync(new URL('../../mobile/bytebay/lib/core/network/product_images.dart', import.meta.url), 'utf8')
  for (const [kind, file] of Object.entries(mediaFiles)) assert.ok(dart.includes("'" + kind + "': '" + file + "'"))
  for (const file of ['orbit-lilac.webp', 'orbit-carbon.webp', 'orbit-peach.webp', 'gpu.webp', 'ram.webp', 'mouse.webp', 'lap.webp', 'tower.webp', 'headset.webp', 'room.webp']) {
    assert.deepEqual(
      readFileSync(new URL('../../shared/catalog/media/' + file, import.meta.url)),
      readFileSync(new URL('../../mobile/bytebay/assets/catalog/' + file, import.meta.url)),
    )
  }
})
