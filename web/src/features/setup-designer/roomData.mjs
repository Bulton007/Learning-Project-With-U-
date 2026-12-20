import { price } from '../pc-builder/parts.mjs'
export const names = ['PC', 'Monitor', 'Keyboard', 'Mouse', 'Desk']
export const models = [
  [
    ['Studio PC', 4280000, 24, 43, '32 GB · 1 TB'],
    ['Studio PC Ice', 5900000, 24, 43, '64 GB · 2 TB'],
    ['My custom PC', 0, 24, 43, 'PC builder'],
  ],
  [
    ['Vista 24″', 650000, 54, 22, '1080p · 144 Hz'],
    ['Vista 27″', 1140000, 61, 23, '1440p · 180 Hz'],
    ['Horizon 34″', 1870000, 81, 26, 'Ultrawide · 165 Hz'],
  ],
  [
    ['Orbit 75', 420000, 34, 14, 'Lilac · Wireless'],
    ['Orbit Noir', 385000, 36, 15, 'Carbon · Wired'],
    ['Orbit Mini', 295000, 29, 12, 'Snow · Wireless'],
  ],
  [
    ['Arc Mouse', 48000, 7, 12, 'Graphite'],
    ['Arc Pro', 143000, 7, 12, 'Snow'],
    ['Arc Air', 189000, 7, 12, 'Coral'],
  ],
  [
    ['Shift 160', 749000, 160, 78, 'Graphite · 160 cm'],
    ['Drift 180', 960000, 180, 80, 'Oak · 180 cm'],
    ['Alba 150', 695000, 150, 75, 'Snow · 150 cm'],
  ],
]
export const clamp = (v, min, max) => Math.max(min, Math.min(v, max))
export const baseSetup = () => ({
  v: [0, 1, 0, 0, 0],
  rgb: 0,
  points: [
    [59, -7, 0],
    [-11, -17, 0],
    [-12, 17, 0],
    [16, 17, 0],
    [0, 0, 0],
  ],
  disabled: [false, false, false, false, false],
})
export function model(s, i) {
  const v = s.v[i]
  if (i === 0 && v === 2 && s.build) {
    const mini = s.build.parts[0] === 2
    return ['My custom PC', price(s.build.parts), mini ? 21 : 24, mini ? 36 : 43, '8 parts']
  }
  return models[i][v]
}
export const roomPrice = (s) => names.reduce((a, n, i) => a + (s.disabled[i] ? 0 : model(s, i)[1]), 0)
export function radius(s, i) {
  let [, , width, depth] = model(s, i),
    a = (s.points[i][2] * Math.PI) / 180,
    c = Math.abs(Math.cos(a)),
    t = Math.abs(Math.sin(a))
  return [(width * c + depth * t) / 2, (depth * c + width * t) / 2]
}
export function moveTo(s, i, x, z, angle = s.points[i][2]) {
  const a = { ...s, points: s.points.slice() }
  a.points[i] = [x, z, angle]
  const [rx, rz] = radius(a, i),
    [, , w, d] = model(a, 4)
  const mx = i === 4 ? 128 - rx : w / 2 - rx - 1,
    mz = i === 4 ? 72 - rz : d / 2 - rz - 1
  a.points[i] = [clamp(Math.round(x), -mx, mx), clamp(Math.round(z), -mz, mz), angle]
  return a
}
export function fitAll(s) {
  return names.reduce((a, n, i) => moveTo(a, i, ...a.points[i]), s)
}
export function arrange(s, left = false) {
  let q = left ? -1 : 1,
    [, , w] = model(s, 4)
  return fitAll({
    ...s,
    points: [
      [(w / 2 - 16) * q, -9, 0],
      [-12 * q, -18, 0],
      [-13 * q, 17, 0],
      [17 * q, 17, 0],
      [0, 0, 0],
    ],
  })
}
export function overlaps(s) {
  for (let i = 0; i < 4; i++)
    if (!s.disabled[i]) {
      const [a, b] = radius(s, i)
      for (let j = 0; j < i; j++)
        if (!s.disabled[j]) {
          const [c, d] = radius(s, j)
          if (
            Math.abs(s.points[i][0] - s.points[j][0]) < a + c &&
            Math.abs(s.points[i][1] - s.points[j][1]) < b + d
          )
            return [j, i]
        }
    }
  return null
}
export function selectModel(s, i, id, custom) {
  const v = s.v.slice(),
    disabled = s.disabled.slice()
  v[i] = id
  disabled[i] = false
  let next = { ...s, v, disabled }
  if (i === 0) {
    if (id === 2) next.build = { ...custom, rgb: s.rgb }
    else delete next.build
  }
  return fitAll(next)
}
