import { useRef, useEffect } from 'react'
import { lights } from '../pc-builder/parts.mjs'
import { model, clamp, moveTo, overlaps } from './roomData.mjs'
const pi = Math.PI,
  tau = pi * 2
const deg = pi / 180
const inside = (x, y, ps) => {
  let hit = false
  for (let i = 0, j = ps.length - 1; i < ps.length; j = i++) {
    const [a, b] = ps[i],
      [c, d] = ps[j]
    if (b > y != d > y && x < ((c - a) * (y - b)) / (d - b) + a) hit = !hit
  }
  return hit
}
function paint(g, W, H, s, yaw, elevation, zoom, t, active, mini, dragged) {
  const C = Math.cos(yaw),
    S = Math.sin(yaw),
    U = Math.sin(elevation),
    V = Math.cos(elevation)
  const [, , dw, dd] = model(s, 4),
    [dx, dz] = s.points[4],
    top = 74
  const plan = U > 0.97
  const sc =
    Math.min(W / (mini ? 213 : 246 + Math.max(0, dw - 160)), H / (mini ? 177 : 202 - 29 * U ** 4)) * zoom
  const cx = W * 0.5,
    cy = H * 0.5 + (mini ? 95 : 77) * sc * V
  const rgb = s.rgb,
    on = rgb !== 6
  const hue = (shift = 0, l = 65) =>
    on ? (rgb === 0 ? 'hsl(' + ((257 + shift + t * 18) % 360) + ' 98% ' + l + '%)' : lights[rgb]) : '#504f6c'
  const a = hue(-55),
    b = hue(46),
    hot = hue(76),
    cold = hue(-80)
  const hits = [],
    clash = overlaps(s)
  let ox = 0,
    oz = 0,
    ca = 1,
    sa = 0,
    idx = -1
  function place(x, z, r = 0, i = -1) {
    ox = x
    oz = z
    ca = Math.cos(r * deg)
    sa = Math.sin(r * deg)
    idx = i
  }
  function pt(x, y, z) {
    const X = ox + x * ca - z * sa,
      Z = oz + x * sa + z * ca
    return [cx + sc * (X * C - Z * S), cy + sc * ((X * S + Z * C) * U - y * V)]
  }
  function basis({ x, y, z, k = 0, w, h }) {
    const p = pt(x, y, z),
      v = k === 1 ? pt(x, y, z + 1) : pt(x + 1, y, z),
      u = k === 2 ? pt(x, y, z + 1) : pt(x, y - 1, z)
    g.setTransform(v[0] - p[0], v[1] - p[1], u[0] - p[0], u[1] - p[1], ...p)
    g.translate(-w / 2, -h / 2)
  }
  const grad = (x, y, xx, yy, ...colors) => {
    const l = g.createLinearGradient(x, y, xx, yy)
    colors.forEach((c, i) => l.addColorStop(i / (colors.length - 1), c))
    return l
  }
  function rect(x, y, w, h, c, r = 0) {
    g.fillStyle = c
    if (r) {
      g.beginPath()
      g.roundRect(x, y, w, h, r)
      g.fill()
    } else g.fillRect(x, y, w, h)
  }
  function line(x, y, X, Y, c, w = 0.35) {
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(X, Y)
    g.lineWidth = w
    g.strokeStyle = c
    g.stroke()
  }
  function circle(x, y, r, c, l = 0) {
    g.beginPath()
    g.arc(x, y, r, 0, tau)
    if (l) {
      g.lineWidth = l
      g.strokeStyle = c
      g.stroke()
    } else {
      g.fillStyle = c
      g.fill()
    }
  }
  function poly(points, c, stroke = 0) {
    g.beginPath()
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
    g.closePath()
    if (stroke) {
      g.lineWidth = stroke
      g.strokeStyle = c
      g.stroke()
    } else {
      g.fillStyle = c
      g.fill()
    }
  }
  function glow(x, y, r, col, p = 0.32, aspect = 1) {
    g.save()
    g.translate(x, y)
    g.scale(1, aspect)
    g.globalAlpha *= p
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, r)
    gr.addColorStop(0, col)
    gr.addColorStop(1, 'transparent')
    if (col !== 'black') g.globalCompositeOperation = 'lighter'
    circle(0, 0, r, gr)
    g.restore()
  }
  function neon(x, y, X, Y, col, w = 0.7) {
    if (!on) {
      line(x, y, X, Y, '#595770', w)
      return
    }
    g.save()
    g.shadowBlur = Math.min(25, sc * 3)
    g.shadowColor = col
    line(x, y, X, Y, col, w * 2.3)
    line(x, y, X, Y, '#ffffffdc', w * 0.5)
    g.restore()
  }
  function text(str, x, y, size, c = 'white') {
    g.fillStyle = c
    g.font = 'bold ' + size * 10 + 'px Arial'
    g.save()
    g.translate(x, y)
    g.scale(0.1, 0.1)
    g.fillText(str, 0, 0)
    g.restore()
  }
  function hit(x, y, z, w, h, d) {
    if (idx < 0 || mini) return
    const front = ((C * ca - S * sa >= 0 ? 1 : -1) * d) / 2,
      side = ((S * ca + C * sa >= 0 ? 1 : -1) * w) / 2,
      yt = y + h / 2
    hits.push(
      [
        idx,
        [
          pt(x - w / 2, yt, z - d / 2),
          pt(x + w / 2, yt, z - d / 2),
          pt(x + w / 2, yt, z + d / 2),
          pt(x - w / 2, yt, z + d / 2),
        ],
      ],
      [
        idx,
        [
          pt(x - w / 2, yt, z + front),
          pt(x + w / 2, yt, z + front),
          pt(x + w / 2, y - h / 2, z + front),
          pt(x - w / 2, y - h / 2, z + front),
        ],
      ],
      [
        idx,
        [
          pt(x + side, yt, z - d / 2),
          pt(x + side, yt, z + d / 2),
          pt(x + side, y - h / 2, z + d / 2),
          pt(x + side, y - h / 2, z - d / 2),
        ],
      ],
    )
  }
  function box(x, y, z, w, h, d, color, front, side, lid, click = true) {
    if (click) hit(x, y, z, w, h, d)
    function face(x, y, z, k, w, h, light, fn) {
      basis({ x, y, z, k, w, h })
      rect(-0.018, -0.018, w + 0.036, h + 0.036, color)
      if (light) rect(0, 0, w, h, light)
      if (fn) fn(w, h)
      g.lineWidth = 0.13
      g.strokeStyle = '#ffffff24'
      g.strokeRect(0, 0, w, h)
    }
    face(x + ((S * ca + C * sa >= 0 ? 1 : -1) * w) / 2, y, z, 1, d, h, '#0003154a', side)
    if (V > 0.001) face(x, y, z + ((C * ca - S * sa >= 0 ? 1 : -1) * d) / 2, 0, w, h, null, front)
    face(x, y + h / 2, z, 2, w, d, '#d5d9ff20', lid)
  }
  function surface(y, fn) {
    basis({ x: 0, y, z: 0, k: 2, w: 0, h: 0 })
    fn()
  }
  function fan(x, y, r, shift) {
    g.save()
    g.translate(x, y)
    g.scale(r / 10, r / 10)
    const ring = on ? grad(-7, -8, 7, 8, hue(shift - 52), hue(shift + 38), hue(shift + 90)) : '#62637b'
    circle(0, 0, 10, '#08091b')
    if (on) glow(0, 0, 14, hue(shift), 0.68)
    circle(0, 0, 9.3, ring, 1.2)
    circle(0, 0, 8.7, '#fff8', 0.25)
    g.save()
    g.rotate(t * 1.9 + shift)
    for (let i = 0; i < 9; i++) {
      g.rotate(tau / 9)
      g.beginPath()
      g.moveTo(-1.6, -2)
      g.quadraticCurveTo(-6, -8, 2.5, -8)
      g.lineTo(0.9, -2)
      g.fillStyle = grad(
        0,
        -9,
        0,
        -1,
        ring instanceof Object ? hue(shift + 10) : '#88899b',
        '#23243b',
        '#17172b',
      )
      g.fill()
    }
    g.restore()
    circle(0, 0, 2.6, '#17182a')
    circle(0, 0, 2.6, ring, 0.38)
    for (let j = -1; j < 2; j++) line(j - 0.2, 0.64, j + 0.2, -0.64, '#eee', 0.34)
    g.restore()
  }
  function landscape(w, h) {
    g.save()
    g.beginPath()
    g.rect(0, 0, w, h)
    g.clip()
    rect(0, 0, w, h, grad(0, 0, 0, h, '#10133b', '#5732a4', '#fc70ae', '#fc9878', '#351b54'))
    for (let i = 0; i < 90; i++)
      circle(
        (w * ((i * 137) % 193)) / 193,
        (h * ((i * i * 17) % 119)) / 214,
        0.036 + (i % 4) * 0.027,
        '#ffffffb3',
      )
    let px = w * 0.6,
      py = h * 0.432
    glow(px, py, h * 0.47, '#ff6159', 0.48)
    circle(px, py, h * 0.254, grad(0, h * 0.19, 0, h * 0.69, '#fff3b4', '#ffbe86', '#ff5977'))
    for (let j = 0; j < 8; j++)
      rect(px - 0.27 * h, py + h * j * 0.031, h * 0.54, h * (0.003 + j * 0.0015), '#ac417eaa')
    for (let k = 0; k < 4; k++) {
      const path = [[0, h]]
      for (let j = 0; j <= 118; j++) {
        let u = j / 118,
          v =
            0.57 +
            k * 0.075 +
            Math.sin(9 * u + k * 1.7) * 0.075 +
            Math.sin(27 * u + k * 0.9) * 0.038 +
            Math.cos(74 * u) * 0.014 +
            0.014 * Math.sin(158 * u)
        path.push([u * w, (v - 0.29 * Math.abs(u - 0.57)) * h])
      }
      path.push([w, h])
      poly(path, ['#832973', '#472269', '#231754', '#100f36'][k])
    }
    rect(0, 0.795 * h, w, 0.205 * h, grad(0, 0.8 * h, 0, h, '#764097', '#17103c'))
    for (let i = 0; i < 44; i++)
      rect(
        px + w * (0.09 * Math.sin(i * 129) - 0.09),
        h * (0.798 + i / 221),
        w * (0.08 + 0.125 * (1 - i / 44)),
        0.13,
        '#ffa299b0',
      )
    poly(
      [
        [0, h],
        [0, h * 0.51],
        [w * 0.19, h * 0.77],
        [w * 0.42, h],
      ],
      '#0c0c2a',
    )
    poly(
      [
        [w, h],
        [w, h * 0.45],
        [w * 0.89, h * 0.78],
        [w * 0.72, h],
      ],
      '#090b2a',
    )
    g.restore()
  }
  g.resetTransform()
  g.clearRect(0, 0, W, H)
  rect(0, 0, W, H, '#100e20')
  // Floor and backdrop share the same camera as the furniture.
  surface(0, () => {
    rect(-650, -83, 1300, 710, grad(0, -82, 0, 166, '#302842', '#242337', '#161522', '#12111e'))
    for (let i = -25; i < 25; i++) {
      let x = i * 22
      line(x, -82, x, 440, '#0f0d237e', 0.52)
      line(x + 0.7, -82, x + 0.7, 440, '#8284a321', 0.24)
      for (let j = -1; j < 3; j++)
        line(x, j * 100 + (i % 3) * 33, x + 22, j * 100 + (i % 3) * 33, '#10122190', 0.32)
    }
    if (on) {
      glow(-61, -80, 188, a, 0.32, 0.6)
      glow(62, -80, 139, b, 0.4, 0.65)
    }
    rect(-113, -61, 226, 135, '#171623', 6)
    rect(-111, -59, 222, 131, '#393448', 5)
    rect(-110, -58, 220, 129, '#222030', 4)
    glow(dx, dz, 134, 'black', 0.95, 0.5)
  })
  if (V > 0.002) {
    basis({ x: 0, y: 0, z: -83, w: 0, h: 0 })
    rect(-730, -630, 1460, 630, grad(0, -204, 0, 0, '#111128', '#212142', '#141527', '#201932'))
    if (on) {
      glow(-66, -96, 167, a, 0.44)
      glow(83, -96, 151, b, 0.49)
    }
    for (let j = -48; j < 49; j++)
      if (j < -15 || j > 13) {
        rect(j * 5, -280, 4.1, 277, grad(j * 5, 0, j * 5 + 4, 0, '#101024dd', '#39375fa6', '#1c1932d9'))
        line(j * 5, -288, j * 5, -2, '#9496cc5e', 0.18)
      }
    for (let x of [-78, 69]) neon(x, -295, x, -2, x < 0 ? a : b, 0.36)
    neon(-368, -2, 363, -2, b, 0.52)
    // Backlit ceramic tiles
    for (let [i, j] of [
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
      [4, 0],
      [1, -1],
      [2, -1],
      [3, -1],
      [2, 1],
      [3, 1],
      [4, 1],
      [5, 1],
    ]) {
      let X = 7 + i * 12.9 + j * 6.45,
        Y = -147 + j * 11.15
      let tile = Array.from({ length: 6 }, (_, m) => [
        X + 6.9 * Math.sin((m * pi) / 3),
        Y + 6.9 * Math.cos((m * pi) / 3),
      ])
      const q = (i + 2 * j + 7) % 4,
        k = hue(7 + i * 16 - j * 7)
      if (on && q !== 2) glow(X, Y, 24, k, 0.33)
      poly(tile, on && q !== 2 ? grad(X - 4, Y - 3, X + 5, Y + 6, q === 1 ? '#fffbff' : k, k) : '#33334e')
      poly(tile, '#fff6', 0.35)
    }
    // Framed print and glowing linear wall lights
    rect(-70, -172, 50, 64, '#0c0b1d', 0.7)
    rect(-68, -170, 46, 60, '#9288b6')
    g.save()
    g.translate(-67, -169)
    landscape(44, 58)
    g.restore()
    for (let i = 0; i < 3; i++) neon(-113 + 9 * i, -175 + i * 9, -113 + 9 * i, -67 - i * 8, a, 0.83)
    if (on) {
      glow(dx - 24, -112, 80, a, 0.42)
      glow(dx + 42, -80, 85, b, 0.49)
    }
  }
  // Desk frame
  place(dx, dz, 0, 4)
  const finish = s.v[4],
    leg = finish === 2 ? '#bfc0da' : '#1a1a2b',
    surfaceColor = ['#2b2b41', '#905e45', '#dad8e7'][finish]
  const r = dw / 2 - 10
  for (let x of [-r, r]) {
    surface(0.1, () => glow(x, 0, 29, 'black', 0.91, 1.7))
    box(x, 1.6, 0, 9, 3.2, dd - 11, leg, null, null, (w, h) => {
      rect(0.9, 1, w - 1.8, h - 2, '#06071460', 1)
    })
    box(x, 35, 0, 7, 65, 10, leg, (w, h) => {
      rect(1, 1, w - 2, h - 2, '#11102848')
      neon(2, h * 0.53, 2, h - 3, x < 0 ? a : b, 0.31)
    })
    box(x, 52, 0, 8.4, 34, 11, leg)
    box(x, 69, 0, 11, 3, dd - 13, leg)
  }
  box(0, 65, -16, dw - 19, 5, 6, leg)
  box(
    0,
    72,
    0,
    dw,
    4,
    dd,
    surfaceColor,
    (w, h) => {
      rect(0, 0, w, h, grad(0, 0, w, 0, '#ffffff28', '#11102345', '#ffffff05'))
      if (on) {
        rect(1, h - 1.8, w - 2, 1.3, grad(1, 0, w, 0, a, b, hot))
        line(1, h - 1, w - 1, h - 1, '#fff9', 0.33)
      }
    },
    (w, h) => {
      if (on) neon(1, h - 1, w - 1, h - 1, b, 0.32)
    },
    (w, h) => {
      rect(0, 0, w, h, grad(0, 0, w, h, '#ffffff0a', '#16142d44', '#12112755'))
      if (finish === 1) for (let i = 0; i < 132; i++) line(0, i * 0.65, w, i * 0.65 + 0.34, '#35122233', 0.12)
      if (on) {
        glow(22, 11, 83, a, 0.4)
        glow(w - 22, 21, 70, b, 0.32)
      }
      rect(w / 2 - 56, h - 42, 103, 37, '#161626', 2)
      for (let j = 0; j < 16; j++)
        line(w / 2 - 52 + j * 3, h - 7, w / 2 - 35 + j * 3, h - 39, '#67619825', 0.38)
      if (on) line(w / 2 - 54, h - 5.5, w / 2 + 45, h - 5.5, grad(w / 2 - 54, 0, w / 2 + 45, 0, a, b), 0.45)
    },
  )
  box(-dw * 0.32, 68, dd / 2 - 1, 16, 3.6, 3, '#10101d', (w, h) => {
    text('74', 2, 2.7, 2.4, '#acfcfe')
    text('−   +', 9, 2.5, 2, '#c0bdd7')
  })
  if (active === 4 && !mini)
    surface(top + 0.04, () => {
      g.strokeStyle = '#f3f1ff'
      g.lineWidth = 0.7
      g.strokeRect(-dw / 2, -dd / 2, dw, dd)
    })
  // Shadows are projected onto the desk before drawing solid objects.
  const order = [0, 1, 2, 3]
    .filter((i) => !s.disabled[i])
    .sort((i, j) => {
      let m = s.points[i],
        n = s.points[j]
      return (m[1] - n[1]) * C + (m[0] - n[0]) * S
    })
  for (let i of order) {
    let [x, z, rot] = s.points[i],
      [, , w, d] = model(s, i)
    place(dx + x, dz + z, rot, i)
    surface(top + 0.06, () => {
      glow(0, 2, w * 0.78, 'black', 0.99, (d / w) * 1.3)
      if (on) glow(0, -d * 0.09, w * 0.73, i % 2 ? a : b, 0.38, d / w)
      if (!mini && (active === i || clash?.includes(i))) {
        g.strokeStyle = clash?.includes(i) ? '#ff9469' : '#e4dcff'
        g.lineWidth = 0.6
        g.beginPath()
        g.roundRect(-w / 2 - 1, -d / 2 - 1, w + 2, d + 2, 1.6)
        g.stroke()
        if (active === i) {
          for (let k of [-1, 1])
            for (let l of [-1, 1]) circle(k * (w / 2 + 1), l * (d / 2 + 1), 0.85, 'white')
        }
      }
    })
  }
  for (let i of order) {
    let [x, z, rot] = s.points[i],
      [, , w, d] = model(s, i),
      v = s.v[i]
    place(dx + x, dz + z, rot, i)
    let y = top + (dragged === i ? 1.7 : 0)
    if (i === 0) {
      const ice = v === 1 || (v === 2 && s.build?.parts[0] === 1),
        small = d < 38,
        h = small ? 39 : 48,
        body = ice ? '#d5dbf5' : '#191b2d',
        trim = ice ? '#939bb7' : '#373851'
      box(0, y + 1, 0, w - 3, 2, d - 4, '#10101c')
      box(
        0,
        y + 2 + h / 2,
        0,
        w,
        h,
        d,
        body,
        (w, h) => {
          rect(1, 1, w - 2, h - 2, '#0a091c', 0.7)
          const n = small ? 2 : 3,
            rr = small ? 8.2 : 7.1
          for (let k = 0; k < n; k++) fan(w / 2, h / 2 + (k - (n - 1) / 2) * (rr * 2 + 0.63), rr, 45 + k * 44)
          if (on) {
            neon(1.5, 2, 1.5, h - 2, b, 0.3)
            neon(w - 1.5, 2, w - 1.5, h - 2, a, 0.3)
          }
          rect(1, 1, w - 2, h - 2, grad(0, 0, w, h, '#ccd3ff32', '#b1bcff05', '#f0dfff1b'))
        },
        (w, h) => {
          rect(1, 1, w - 2, h - 2, '#111322')
          rect(2, 2, w - 4, h - 4, grad(0, 0, w, h, '#30334b', '#101123', '#2b3051'))
          rect(4, 6, w * 0.58, h * 0.49, '#0c0f1c')
          rect(3, 3, w * 0.72, 3, trim)
          fan(w * 0.33, h * 0.32, h * 0.116, 70)
          for (let j = 0; j < (s.build?.parts[4] === 1 ? 4 : 2); j++)
            neon(w * 0.54 + j * 2.25, 7, w * 0.54 + j * 2.25, h * 0.48, j % 2 ? b : a, 0.59)
          rect(2, h * 0.54, w * 0.78, 6, '#171627')
          rect(2, h * 0.66, w * 0.78, 0.7, on ? grad(0, 0, w, 0, a, b) : trim)
          text('N O V A', 5, h * 0.62, 2.2, '#ebebff')
          rect(2, h * 0.78, w - 4, h * 0.2, body)
          for (let j = 0; j < 12; j++) rect(w * 0.55 + j, h * 0.81, 0.51, h * 0.12, '#030311')
          if (on) {
            neon(2, h * 0.78, w - 2, h * 0.78, a, 0.34)
            glow(w * 0.53, h * 0.37, 17, a, 0.32)
          }
          rect(1, 1, w - 2, h - 2, grad(0, 0, w, h, '#d2e7ff54', '#b4b1ff06', '#bfccff18'))
        },
        (w, h) => {
          rect(2, 2, w - 4, h - 7, trim, 1)
          for (let j = 0; j < h - 9; j += 1.3) rect(3, 3 + j, w - 6, 0.65, '#101122')
          circle(w - 4, h - 2.8, 0.9, on ? a : trim)
        },
      )
    } else if (i === 1) {
      const th = v === 2 ? 34 : w * 0.557,
        base = '#202133'
      box(0, y + 1, 0, 27, 1.8, 16, base, null, null, (w, h) => {
        line(2, h - 1, w - 2, h - 1, on ? a : '#444555', 0.55)
      })
      box(0, y + 13, -2, 4.8, 25, 4, base)
      const level = y + 10 + th / 2
      box(
        0,
        level,
        0,
        w,
        th,
        3,
        '#0b0c17',
        (a, bh) => {
          g.save()
          g.translate(0.9, 0.85)
          landscape(a - 1.8, bh - 2.45)
          g.restore()
          rect(0.9, 0.85, a - 1.8, bh - 2.45, grad(0, 0, a, bh, '#ffffff1a', '#dfd7ff0a', '#dfefff00'))
          text('B Y T E B A Y', a * 0.45, bh - 0.5, 0.86)
          circle(a - 2, bh - 0.78, 0.26, '#67f5da')
        },
        null,
        (ww, hh) => {
          if (on) neon(1, 0.45, ww - 1, 0.45, cold, 0.31)
        },
      )
      if (plan) hit(0, y + 1, 0, w, 4, 15)
      surface(y + 0.25, () => {
        if (on) glow(0, 5, 33, b, 0.24, 0.45)
      })
    } else if (i === 2) {
      const cap = v === 1 ? '#363750' : v === 0 ? '#efeaff' : '#ecf3ff',
        base = v === 1 ? '#141323' : v === 0 ? '#8c75cb' : '#b4bdda'
      box(
        0,
        y + 0.85,
        0,
        w,
        1.7,
        d,
        base,
        (w, h) => {
          if (on) neon(0.3, h * 0.72, w - 0.3, h * 0.72, b, 0.22)
        },
        null,
        (w, h) => {
          rect(0.38, 0.38, w - 0.76, h - 0.76, on ? grad(0, 0, w, h, a, b, hot) : '#262035', 0.6)
          const rows = v === 2 ? 5 : 6,
            n = v === 2 ? 14 : 16
          let sw = (w - 1) / n,
            sh = (h - 1) / rows
          for (let j = 0; j < rows; j++)
            for (let k = 0; k < n; k++) {
              let span = j === rows - 1 && k === 3 ? 6 : 1
              const xx = 0.6 + k * sw,
                yy = 0.6 + j * sh,
                L = sw * span - 0.24
              rect(xx, yy, L, sh - 0.16, '#201e34', 0.22)
              rect(
                xx,
                yy,
                L,
                sh - 0.47,
                (j === 0 && k === 0) || (j === rows - 3 && k === n - 1)
                  ? '#ff834b'
                  : j === 0 || k === 0 || k === n - 1 || span === 6
                    ? base
                    : cap,
                0.23,
              )
              k += span - 1
            }
        },
      )
      hit(0, y + 1, 0, w + 1, 3, d + 2)
    } else {
      const body = ['#50516a', '#e5ebff', '#ff8f76'][v]
      hit(0, y + 1.75, 0, 11, 4, 15)
      for (let q = 0; q <= 7; q++)
        surface(y + 0.36 + q * 0.44, () => {
          let f = Math.sqrt(1 - (q * q) / 73)
          g.beginPath()
          g.ellipse(0, q * 0.14, 3.5 * f, 5.8 * f, 0, 0, tau)
          g.fillStyle = q === 1 && on ? a : grad(-3, 0, 3, 0, '#191727', body, body, '#242434')
          g.fill()
        })
      surface(y + 3.68, () => {
        line(0, -4, 0, 0, '#151221', 0.31)
        rect(-0.5, -3, 1, 2.5, on ? hot : '#272837', 0.4)
        circle(0, 2.4, 0.76, on ? a : '#272738', 0.35)
      })
    }
  }
  g.resetTransform()
  return { hits, sc, C, S, U, dx, dz }
}
export function RoomScene({
  scene,
  active = -1,
  onMove,
  onSelect,
  view = 0,
  motion = true,
  mini = false,
  zoom = 1,
  reset = 0,
}) {
  const ref = useRef(),
    latest = useRef()
  latest.current = { scene, active, onMove, onSelect, view, motion, mini, zoom, reset }
  useEffect(() => {
    let node = ref.current,
      g = node.getContext('2d'),
      w = 0,
      h = 0,
      drag = null,
      layout,
      visible = true,
      dirty = true,
      raf,
      last = 0,
      t = 0,
      az = -0.37,
      pitch = 0.32,
      goal = az,
      tilt = pitch,
      prev = '',
      z = 1
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    const resize = () => {
      let d = Math.min(2, Math.max(1.3, devicePixelRatio || 1))
      w = node.width = Math.round(node.clientWidth * d)
      h = node.height = Math.round(node.clientHeight * d)
      dirty = true
    }
    const ro = new ResizeObserver(resize)
    ro.observe(node)
    resize()
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      dirty = true
    })
    io.observe(node)
    function draw(now) {
      raf = requestAnimationFrame(draw)
      if (!visible || !w || !h || document.hidden) return
      let { scene, view, active, motion, zoom, reset } = latest.current
      const run = !mini && motion && !reduce
      if (prev !== view + '-' + reset) {
        prev = view + '-' + reset
        ;[goal, tilt] = [
          [-0.37, 0.32],
          [0, 0.21],
          [0, pi / 2],
        ][view]
        dirty = true
      }
      const unsettled = Math.abs(goal - az) + Math.abs(tilt - pitch) + Math.abs(zoom - z) > 0.0003
      if (!dirty && ((!run && !unsettled) || now - last < (drag || unsettled ? 16 : 47))) return
      if (run) t += Math.min(65, now - last) * 0.001
      last = now
      dirty = false
      const k = run && !drag && unsettled ? 0.21 : 1
      az += (goal - az) * k
      pitch += (tilt - pitch) * k
      z += (zoom - z) * k
      layout = paint(g, w, h, scene, az, pitch, z, t, active, mini, drag?.id)
    }
    function point(e) {
      const r = node.getBoundingClientRect()
      return [((e.clientX - r.left) * w) / r.width, ((e.clientY - r.top) * h) / r.height]
    }
    if (!mini) {
      node.onpointerdown = (e) => {
        if (!layout || drag) return
        const [x, y] = point(e)
        let id = -1
        for (let n = layout.hits.length - 1; n >= 0; n--) {
          const [i, polygon] = layout.hits[n]
          if (inside(x, y, polygon)) {
            id = i
            break
          }
        }
        node.setPointerCapture(e.pointerId)
        drag = { x, y, id, az, pitch, layout, start: latest.current.scene, ptr: e.pointerId }
        if (id >= 0) latest.current.onSelect(id)
        dirty = true
      }
      node.onpointermove = (e) => {
        if (!drag || drag.ptr !== e.pointerId) return
        const [x, y] = point(e),
          { id, start, layout: l } = drag
        let X = (x - drag.x) / l.sc,
          Z = (y - drag.y) / l.sc / l.U
        if (id < 0) {
          if (latest.current.view !== 2) {
            goal = clamp(drag.az - X * 0.012, -1.2, 1.2)
            tilt = clamp(drag.pitch + ((y - drag.y) * 1.6) / h, 0.18, 1.23)
          }
        } else {
          const [px, pz] = start.points[id]
          latest.current.onMove(moveTo(start, id, px + X * l.C + Z * l.S, pz - X * l.S + Z * l.C), drag)
        }
        dirty = true
      }
      node.onpointerup =
        node.onpointercancel =
        node.onlostpointercapture =
          (e) => {
            if (drag && drag.ptr === e.pointerId) {
              drag = null
              dirty = true
            }
          }
      node.onkeydown = (e) => {
        const { active: i, scene: s } = latest.current
        if (i < 0 || s.disabled[i] || !e.key.startsWith('Arrow')) return
        e.preventDefault()
        const [x, y] = s.points[i],
          d = e.shiftKey ? 5 : 1
        latest.current.onMove(
          moveTo(
            s,
            i,
            x + d * ((e.key === 'ArrowRight') - (e.key === 'ArrowLeft')),
            y + d * ((e.key === 'ArrowDown') - (e.key === 'ArrowUp')),
          ),
        )
      }
    }
    node.invalidate = () => {
      dirty = true
    }
    raf = requestAnimationFrame(draw)
    return () => {
      ro.disconnect()
      io.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [])
  useEffect(() => {
    ref.current?.invalidate?.()
  }, [scene, view, motion, zoom, active, reset])
  return (
    <canvas
      ref={ref}
      className="roomCanvas"
      tabIndex={mini ? -1 : 0}
      role="img"
      aria-label={
        mini
          ? 'Gaming setup'
          : '3D gaming room. Drag equipment to move it or drag the background to orbit. Use arrows to move the selected item.'
      }
    />
  )
}
