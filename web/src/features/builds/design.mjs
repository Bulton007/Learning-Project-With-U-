import { initial, inventory, lights } from '../pc-builder/parts.mjs'
import { baseSetup, model, fitAll } from '../setup-designer/roomData.mjs'

export const storageKey = 'bytebay.studio.v1'
export const fresh = () => ({ build: initial(), room: baseSetup() })
const validIds = (items, count) =>
  Array.isArray(items) &&
  items.length === count &&
  items.every((id) => Number.isInteger(id) && id >= 0 && id < 3)

// Persist only public preset indices, placement and lighting. Recompute every price.
export function restore(raw) {
  try {
    const { build, room } = JSON.parse(raw)
    if (
      !validIds(build.parts, 8) ||
      !Number.isInteger(build.rgb) ||
      !lights[build.rgb] ||
      !validIds(room.v, 5) ||
      !Array.isArray(room.disabled) ||
      room.disabled.length !== 5 ||
      room.disabled[4] ||
      !room.disabled.every((x) => typeof x === 'boolean') ||
      !Array.isArray(room.points) ||
      room.points.length !== 5 ||
      !room.points.every(
        (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) && Math.abs(p[2]) <= 180,
      )
    )
      return null
    const pc = { parts: build.parts, rgb: build.rgb }
    return {
      build: pc,
      room: fitAll({ v: room.v, points: room.points, disabled: room.disabled, rgb: pc.rgb, build: pc }),
    }
  } catch {
    return null
  }
}

export function shoppingPlan(build, room) {
  const parts = build.parts.map((id, i) => {
    const [name, , cost] = inventory[i][id]
    return { name, amount: cost * 1000, category: 'component' }
  })
  if (!room) return parts
  return room.v.flatMap((id, i) => {
    if (room.disabled[i]) return []
    if (i === 0 && id === 2) return parts
    const [name, amount] = model(room, i)
    return [{ name, amount, category: ['desktop', 'accessory', 'accessory', 'accessory', 'furniture'][i] }]
  })
}

export function matchListing(rows, item) {
  return rows.find(
    (row) =>
      row.name.trim().toLowerCase() === item.name.toLowerCase() &&
      row.category === item.category &&
      Number(row.available) > 0,
  )
}
