import test from 'node:test'
import assert from 'node:assert/strict'
import { demoEnvironment } from '../../backend/services/commerce/db/seed-demo.js'
import { demoProducts } from '../../backend/services/commerce/db/demo-catalog.js'
import { keys, keyPose } from '../../web/src/features/catalog/keyboard.js'

test('demo inventory has every category, stock examples and more than one shop page', () => {
  assert.equal(demoProducts.length, 18)
  assert.equal(new Set(demoProducts.map(p => p.code)).size, 18)
  assert.deepEqual([...new Set(demoProducts.map(p => p.category))].sort(), ['accessory', 'component', 'desktop', 'furniture', 'laptop'])
  assert.ok(demoProducts.every(p => p.code.startsWith('DEMO-') && p.priceKhr > 0 && Object.keys(p.specs).length))
  assert.ok(demoProducts.some(p => p.units === 0))
  assert.ok(demoProducts.filter(p => p.category === 'desktop').every(p => p.units > 0))
})

test('demo command only uses the local installer profile', () => {
  const profile = () => ({ installer: 'fake-for-test' })
  assert.equal(demoEnvironment({}, profile).SQL_HOST, '127.0.0.1')
  assert.equal(demoEnvironment({}, profile).SQL_PORT, '14333')
  assert.throws(() => demoEnvironment({ SQL_HOST: 'external.example' }, profile), /local-only/)
  assert.throws(() => demoEnvironment({}, () => null), /db:setup/)
})

test('original key layout rotates and the lift separates all 83 keycaps', () => {
  assert.equal(keys.length, 83)
  const neutral = keyPose(0, 0), lifted = keyPose(0, 1), rotated = keyPose(1, 1)
  assert.ok(neutral.every(key => key.up === 0))
  assert.ok(lifted.every(key => key.up > 1))
  assert.notDeepEqual(lifted.map(key => key.depth), rotated.map(key => key.depth))
  assert.ok(rotated.every((key, i) => i === 0 || key.depth >= rotated[i - 1].depth))
})
