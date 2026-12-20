import test from 'node:test'
import assert from 'node:assert/strict'
import { check, suggest, price, initial } from '../../web/src/features/pc-builder/parts.mjs'
import {
  baseSetup,
  model,
  moveTo,
  selectModel,
  roomPrice,
  overlaps,
  arrange,
} from '../../web/src/features/setup-designer/roomData.mjs'
import { fresh, restore, shoppingPlan, matchListing } from '../../web/src/features/builds/design.mjs'

test('incompatible parts are flagged and a repair preserves the chosen GPU', () => {
  const { parts } = initial()
  assert.deepEqual(check(parts), [])
  const broken = [2, 0, 2, 2, 2, 0, 2, 1]
  for (const question of ['socket', 'memory', 'GPU', 'radiator', 'W for']) {
    assert.ok(check(broken).some(([, , message]) => message.includes(question)))
  }
  const fixed = suggest(broken, 6)
  assert.equal(fixed[6], 2)
  assert.deepEqual(check(fixed), [])
  assert.equal(
    shoppingPlan({ parts }).reduce((sum, p) => sum + p.amount, 0),
    price(parts),
  )
})

test('room movement clamps to desk, detects overlap and prices an embedded PC once', () => {
  const scene = baseSetup()
  const room = selectModel(scene, 0, 2, initial())
  assert.equal(model(room, 0)[1], price(initial().parts))
  assert.equal(overlaps(arrange(room, true)), null)
  assert.deepEqual(overlaps(moveTo(room, 3, -12, 17)), [2, 3])
  assert.ok(moveTo(room, 3, 1000, 0).points[3][0] < 80)
  room.disabled[3] = true
  const plan = shoppingPlan(initial(), room)
  assert.equal(plan.length, 11)
  assert.equal(
    plan.reduce((sum, p) => sum + p.amount, 0),
    roomPrice(room),
  )
})

test('saved presets validate indices, never trust stored prices and only link exact available models', () => {
  const data = fresh()
  data.room.price = 1
  assert.equal(restore(JSON.stringify(data)).room.price, undefined)
  data.build.parts[4] = 10
  assert.equal(restore(JSON.stringify(data)), null)
  assert.equal(restore('broken'), null)
  const item = { name: 'Nova Air', category: 'component' }
  const live = { ...item, available: '2' }
  assert.equal(
    matchListing(
      [
        { ...live, name: 'Nova Air Max' },
        { ...live, available: '0' },
        { ...live, category: 'desktop' },
        live,
      ],
      item,
    ),
    live,
  )
})
