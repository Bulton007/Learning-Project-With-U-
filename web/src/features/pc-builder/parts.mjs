export const labels = [
  'Case',
  'Motherboard',
  'Processor',
  'CPU cooler',
  'Memory',
  'Storage',
  'Graphics card',
  'Power supply',
]
export const lightNames = ['Aurora', 'Ultraviolet', 'Glacier', 'Mint', 'Sunset', 'Rose', 'Off']
export const lights = ['#ad89ff', '#985aff', '#54ceff', '#41f5bc', '#ff8748', '#ff62ae', '#756f8d']
export const inventory = [
  [
    ['Nova Air', 'ATX · 360 mm GPU · Onyx', 340],
    ['Nova Ice', 'ATX · 360 mm GPU · Snow', 392],
    ['Mini Flux', 'mATX · 275 mm GPU · Slate', 224],
  ],
  [
    ['Axis B650', 'AM5 · DDR5 · ATX', 645],
    ['Pulse B760', 'LGA1700 · DDR4 · mATX', 475],
    ['Axis B650M', 'AM5 · DDR5 · mATX', 548],
  ],
  [
    ['Ryzen 5 7600', 'AM5 · 6 cores · 90 W', 760],
    ['Ryzen 7 7700X', 'AM5 · 8 cores · 140 W', 1140],
    ['Core i5-14400F', 'LGA1700 · 10 cores · 145 W', 698],
  ],
  [
    ['Glide 240', '240 mm liquid · 180 W', 320],
    ['Halo Air', 'Air · 110 W', 129],
    ['Glide 280', '280 mm liquid · 220 W', 435],
  ],
  [
    ['Prism 32 GB', 'DDR5 · 2 × 16 GB', 360],
    ['Prism 64 GB', 'DDR5 · 4 × 16 GB', 720],
    ['Beam 16 GB', 'DDR4 · 2 × 8 GB', 168],
  ],
  [
    ['Swift 1 TB', 'NVMe · PCIe 4.0', 280],
    ['Swift 2 TB', 'NVMe · PCIe 4.0', 495],
    ['Swift 4 TB', 'NVMe · PCIe 4.0', 885],
  ],
  [
    ['RTX 5070', '12 GB · 305 mm · 250 W', 2830],
    ['RTX 5060', '8 GB · 235 mm · 145 W', 1495],
    ['RTX 5080', '16 GB · 340 mm · 360 W', 4670],
  ],
  [
    ['Volt 750 W', '80 Plus Gold · Modular', 395],
    ['Volt 550 W', '80 Plus Bronze', 240],
    ['Volt 1000 W', '80 Plus Platinum · Modular', 728],
  ],
]
export const initial = () => ({ parts: Array(8).fill(0), rgb: 0 })
export const price = (parts) => parts.reduce((n, v, i) => n + inventory[i][v][2] * 1000, 0)
export const power = (p) => [90, 140, 145][p[2]] + [250, 145, 360][p[6]] + 95
export const watts = (p) => [750, 550, 1000][p[7]]
export function check(p) {
  const [c, b, u, k, m, s, g, w] = p,
    errors = []
  if ((b === 1) !== (u === 2))
    errors.push([1, 2, 'The ' + (u === 2 ? 'LGA1700' : 'AM5') + ' CPU needs a matching motherboard socket.'])
  if ((b === 1) !== (m === 2))
    errors.push([1, 4, 'This motherboard needs ' + (b === 1 ? 'DDR4' : 'DDR5') + ' memory.'])
  if (c === 2 && b === 0) errors.push([0, 1, 'Mini Flux fits mATX boards only.'])
  if (c === 2 && g !== 1)
    errors.push([0, 6, 'The ' + [305, 235, 340][g] + ' mm GPU exceeds the 275 mm limit.'])
  if (c === 2 && k === 2) errors.push([0, 3, 'Mini Flux fits radiators up to 240 mm.'])
  if (k === 1 && u !== 0) errors.push([2, 3, 'The CPU exceeds the 110 W air cooler rating.'])
  const need = Math.max(Math.ceil(power(p) * 1.25), [650, 550, 850][g])
  if (watts(p) < need) errors.push([7, 6, 'Choose at least ' + need + ' W for this configuration.'])
  return errors
}
export function suggest(p, last) {
  let best = Infinity,
    answer
  const visit = (i, a, score) => {
    if (score >= best) return
    if (i === 8) {
      if (!check(a).length) {
        answer = a
        best = score
      }
      return
    }
    for (const j of [p[i], (p[i] + 1) % 3, (p[i] + 2) % 3])
      visit(
        i + 1,
        [...a, j],
        score +
          (j === p[i]
            ? 0
            : (last === i ? 100000 : 10000) + Math.abs(inventory[i][j][2] - inventory[i][p[i]][2])),
      )
  }
  visit(0, [], 0)
  return answer
}
