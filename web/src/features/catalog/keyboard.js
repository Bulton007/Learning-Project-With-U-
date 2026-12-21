// Adapted from the supplied ByteBay_Studio.html Orbit 75 canvas renderer.
// World dimensions are in key units; layers are sorted by projected depth.
export const palettes = [
  ['#9181ea', '#dbd4ff', '#f7f6ff', '#b7a5ff', '#7052dc', '#ff764f', '#201655', '#a598ff', '#47387c'],
  ['#1d2633', '#343941', '#373e51', '#545d77', '#2b3257', '#bdf85e', '#e0e5ff', '#b8ff57', '#17182b'],
  ['#d8a0a9', '#ffe7dc', '#fff8ea', '#ffc9ad', '#fc8058', '#de4541', '#672942', '#ffb772', '#843b56'],
]

const layout = [
  'esc _:.4 F1 F2 F3 F4 _:.15 F5 F6 F7 F8 _:.15 F9 F10 F11 F12 _:.2 del _:.2 knob',
  '` 1 2 3 4 5 6 7 8 9 0 - = back:2 _:.25 home',
  'tab:1.5 Q W E R T Y U I O P [ ] \\:1.5 _:.25 pgUp',
  "caps:1.75 A S D F G H J K L ; ' enter:2.25 _:.25 pgDn",
  'shift:2.25 Z X C V B N M , . / shift:1.75 _:.25 ↑ _:.25 end',
  'ctrl:1.25 ◆:1.25 alt:1.25 BYTEBAY:6.25 alt fn ctrl _:.25 ← ↓ →',
]
export const keys = layout.flatMap((row, index) => {
  let position = -8.125
  const result = []
  for (const token of row.split(' ')) {
    const [label, span] = token.split(':')
    const width = Number(span) || 1
    if (label !== '_') {
      const color = ['knob', 'esc', 'enter'].includes(label) ? 5
        : label === 'BYTEBAY' || '←↑↓→◆'.includes(label) ? 4
          : (index === 0 ? Math.floor((parseInt(label.slice(1)) || 0) / 4.4) % 2 === 0 : label.length > 1) ? 3 : 2
      result.push({ label, x: position + width / 2, y: index - 2.65 + (index ? .3 : 0), width: width - .064, row: index, color })
    }
    position += width
  }
  return result
})

export const defaultView = { yaw: -.265, pitch: .75 }
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value))
const shade = (color, amount) => {
  const rgb = parseInt(color.slice(1), 16)
  return 'rgb(' + [16, 8, 0].map(shift => clamp((rgb >> shift & 255) + amount, 0, 255)).join(',') + ')'
}

// All keys lift independently from their switches, and their depth/order is
// recomputed for the current orbit angle. No bitmaps or 3D library required.
export function keyPose(yaw, lift) {
  return keys.map(key => ({
    ...key,
    depth: key.x * Math.sin(yaw) + key.y * Math.cos(yaw),
    up: lift * (1.58 + .16 * (5 - key.row) + .14 * Math.cos(key.x)),
  })).sort((a, b) => a.depth - b.depth)
}

export function paintKeyboard(ctx, width, height, { theme = 0, yaw = defaultView.yaw, pitch = defaultView.pitch, lift = 0, time = 0, motion = false }) {
  if (!width || !height) return
  const colors = palettes[theme] || palettes[0]
  const angle = yaw + (motion ? .028 * Math.sin(time * .76) : 0)
  const tilt = pitch + (motion ? .028 * Math.cos(time * .9) : 0)
  const cos = Math.cos(angle), sin = Math.sin(angle)
  const cp = Math.cos(tilt), sp = Math.sin(tilt)
  const ac = Math.abs(cos), as = Math.abs(sin)
  const extentX = 17.35 * ac + 7.2 * as
  const extentY = (17.35 * as + 7.2 * ac) * cp + sp * (1.8 + lift * 2.35)
  const scale = Math.min(width * .94 / extentX, height * .92 / extentY)
  const cx = width * .507
  const cy = height * (.51 + (motion ? .012 * Math.sin(time * 1.5) : 0)) + (.08 + 1.06 * lift) * scale * sp

  function plane(x, y, z) {
    ctx.setTransform(scale * cos, scale * sin * cp, -scale * sin, scale * cos * cp,
      cx + (x * cos - y * sin) * scale, cy + ((x * sin + y * cos) * cp - z * sp) * scale)
  }
  function gradient(x, y, x2, y2, stops) {
    const g = ctx.createLinearGradient(x, y, x2, y2)
    stops.forEach((color, index) => g.addColorStop(index / (stops.length - 1), color))
    return g
  }
  function rounded(w, h, radius, fill, stroke, lineWidth = .02) {
    ctx.beginPath()
    ctx.roundRect(-w / 2, -h / 2, w, h, radius)
    ctx.fillStyle = fill
    ctx.fill()
    if (stroke) {
      ctx.strokeStyle = stroke
      ctx.lineWidth = lineWidth
      ctx.stroke()
    }
  }
  function plate(z, fill, w = 16.96, h = 6.96, radius = .47, stroke = null) {
    plane(0, 0, z)
    rounded(w, h, radius, typeof fill === 'string' ? fill : gradient(-8, 0, 8, 1, fill), stroke)
  }

  ctx.resetTransform()
  ctx.clearRect(0, 0, width, height)
  plane(0, .63, -1.08)
  ctx.save()
  ctx.scale(1, .37)
  const shadow = ctx.createRadialGradient(0, 0, .01, 0, 0, 9.2)
  shadow.addColorStop(0, '#050216dd')
  shadow.addColorStop(.6, '#08002177')
  shadow.addColorStop(1, '#12102900')
  ctx.fillStyle = shadow
  ctx.fillRect(-10, -10, 20, 20)
  ctx.restore()

  plate(-.86, colors[8], 16.82, 6.82)
  for (let i = 0; i < 10; i++) plate(-.81 + i * .047, [colors[0], colors[8], shade(colors[8], -30), colors[8], colors[0], colors[8]])
  plate(-.359, [colors[7], colors[1], colors[7], colors[4], colors[5], colors[1]], 17, 7)
  for (let i = 0; i < 9; i++) plate(-.302 + i * .038, [colors[1], colors[0], shade(colors[0], -68), shade(colors[0], -33), colors[0], shade(colors[0], -54), colors[1]])
  plate(.02, [colors[1], colors[0], colors[1], colors[0]], 16.97, 6.97, .48, '#ffffffbb')
  plate(.052, [colors[1], colors[0], colors[1]], 16.87, 6.87, .45)
  plate(.057, [colors[8], shade(colors[8], -37), colors[8]], 16.36, 6.39, .19, colors[0])
  for (let row = 0; row < 6; row++) {
    plane(0, row - 2.65 + (row ? .3 : 0), .075)
    rounded(16.23, .97, .12, gradient(-8, 0, 8, 0, [colors[4], colors[7], colors[5], colors[1], colors[7], colors[4]]))
  }
  plane(0, 0, .08)
  ctx.globalAlpha = .43
  rounded(16.4, 6.39, .18, colors[8])
  ctx.globalAlpha = 1

  const posed = keyPose(angle, lift)
  for (const key of posed) {
    plane(key.x, key.y, .09)
    rounded(key.width + .026, .956, .12, '#090528b0')
    if (key.up > .03) {
      plane(key.x, key.y, .14)
      rounded(.61, .6, .095, colors[8], '#d7ccff', .026)
      plane(key.x, key.y, .23)
      rounded(.41, .42, .055, colors[5])
      rounded(.27, .09, .016, '#54274e')
      rounded(.09, .27, .016, '#54274e')
    }
  }
  for (const key of posed) {
    const { x, y, width: w, label, row } = key
    const bottom = .1 + key.up, color = colors[key.color]
    if (label === 'knob') {
      for (let i = 0; i < 11; i++) {
        plane(x, y, bottom + i * .058)
        rounded(.89, .89, .445, gradient(-.45, 0, .45, 0, [shade(color, -40), color, shade(color, 27), shade(color, -55), color]))
      }
      plane(x, y, bottom + .63)
      rounded(.9, .9, .45, gradient(-.34, -.4, .2, .36, [shade(color, 70), color, shade(color, -37)]), '#ffffffaa', .018)
      rounded(.76, .76, .38, color, '#45002955', .024)
      ctx.fillStyle = '#fff'
      ctx.fillRect(-.02, -.37, .04, .22)
      continue
    }
    const thickness = .47 + Math.abs(3 - row) * .022
    const layers = Math.ceil(thickness * sp / .059) + 1
    plane(x, y, bottom)
    const side = gradient(-w / 2, 0, w / 2, 0, [shade(color, -53), shade(color, -117), shade(color, -76), shade(color, -58), shade(color, -31)])
    for (let layer = 0; layer < layers; layer++) {
      const fraction = layer / layers
      plane(x, y, bottom + fraction * thickness)
      rounded(w - .154 * fraction, .933 - .15 * fraction, .119, side)
    }
    plane(x, y, bottom + thickness)
    rounded(w - .134, .801, .12, gradient(-w * .4, -.38, w * .12, .44, [shade(color, 17), color, shade(color, -10), shade(color, -29)]),
      theme === 1 ? '#a5b4da55' : '#ffffff95', .021)
    rounded(w - .215, .723, .093, gradient(0, -.35, 0, .36, [shade(color, -6), shade(color, 7), color]))
    ctx.fillStyle = key.color === 5 || (key.color === 4 && theme === 0) ? (theme === 1 ? '#161c29' : '#ffffff') : colors[6]
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const font = label.length === 1 ? .322 : label === 'BYTEBAY' ? .168 : label.length >= 4 ? .179 : .218
    ctx.font = 'bold ' + font * 100 + 'px Arial'
    ctx.scale(.01, .01)
    ctx.fillText(label === 'back' ? '⌫' : label === 'BYTEBAY' ? 'B Y T E B A Y' : label, 0, 1)
    if (label === 'J' || label === 'F') {
      ctx.fillStyle = '#ffffffce'
      ctx.fillRect(-10, 27, 20, 2)
    }
  }
  ctx.resetTransform()
}
