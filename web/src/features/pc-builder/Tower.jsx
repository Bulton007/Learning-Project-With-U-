import { useEffect, useRef } from 'react'
import { lights, inventory } from './parts.mjs'
const pi = Math.PI,
  tau = pi * 2,
  clamp = (x, a, b) => Math.max(a, Math.min(x, b))
const ease = (t) => 1 - Math.pow(1 - t, 3)
export function Tower({
  build,
  motion = true,
  expanded = false,
  replay = 0,
  reset = 0,
  mini = false,
  spin = false,
  focus = -1,
}) {
  const canvas = useRef(),
    params = useRef()
  params.current = { build, motion, expanded, replay, reset, mini, spin, focus }
  useEffect(() => {
    let node = canvas.current,
      g = node.getContext('2d'),
      w = 0,
      h = 0,
      dirty = true,
      visible = true,
      raf,
      drag = null
    let angle = 0.62,
      goal = angle,
      pitch = 0.245,
      tilt = pitch,
      last = 0,
      time = 0,
      split = 0,
      old = null,
      prev = null,
      resetId,
      started = [],
      flashes = []
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    function fit() {
      let d = Math.min(2, devicePixelRatio || 1)
      w = node.width = Math.round(node.clientWidth * d)
      h = node.height = Math.round(node.clientHeight * d)
      dirty = true
    }
    function frame(now) {
      raf = requestAnimationFrame(frame)
      if (!visible || document.hidden || !w || !h) return
      const { build, motion, expanded, reset, replay, spin, focus } = params.current,
        p = build.parts,
        rgb = build.rgb
      const moving = motion && !mini && !reduced,
        anim = motion && !reduced && !mini
      if (!dirty && now - last < (drag ? 15 : 33)) return
      if (
        !dirty &&
        !moving &&
        Math.abs(goal - angle) + Math.abs(tilt - pitch) + Math.abs(split - Number(expanded)) < 0.001
      )
        return
      let dt = Math.min(65, now - last)
      last = now
      dirty = false
      if (moving) time += dt * 0.001
      if (resetId !== reset) {
        goal = 0.62
        tilt = 0.245
        resetId = reset
      }
      if (spin && moving && !drag) goal += dt * 0.00036
      angle += (goal - angle) * (reduced ? 1 : 0.22)
      pitch += (tilt - pitch) * (reduced ? 1 : 0.21)
      split += (Number(expanded) - split) * (anim ? 0.14 : 1)
      for (let i = 0; i < 8; i++) {
        if (prev !== replay) started[i] = now + [0, 115, 250, 650, 380, 475, 810, 545][i]
        else if (old[i] !== p[i]) {
          started[i] = now
          flashes[i] = now
        }
      }
      prev = replay
      old = p
      const [caseId, mb, cpu, cool, ram, disk, gpu, psu] = p,
        ice = caseId === 1,
        compact = caseId === 2,
        X = compact ? 174 : 210,
        Y = compact ? 193 : 222,
        Z = 108
      let C = Math.cos(angle),
        S = Math.sin(angle),
        V = Math.cos(pitch),
        U = Math.sin(pitch)
      const scale =
        Math.min(w / (mini ? 565 : 670 + split * 250), h / ((mini ? 555 : 617) + split * 210)) *
        (compact ? 1.09 : 1)
      const centerX = w * 0.5 + split * scale * 20,
        centerY = h * (mini ? 0.49 : 0.484)
      g.resetTransform()
      g.clearRect(0, 0, w, h)
      const proj = (x, y, z) => [
        centerX + (x * C - z * S) * scale,
        centerY + (y * V + (x * S + z * C) * U) * scale,
      ]
      const col = (v = 0, l = 64) =>
        rgb === 0 ? 'hsl(' + ((265 + v + time * 32) % 360) + ' 100% ' + l + '%)' : lights[rgb]
      const on = rgb !== 6,
        glow = col(0),
        metal = ice ? '#d9dfef' : compact ? '#45495e' : '#252538',
        dark = ice ? '#8992ad' : '#0c0e1b',
        edge = ice ? '#fbfdff' : '#53566c'
      const rect = (x, y, a, b, c, r = 0) => {
        g.fillStyle = c
        if (r) {
          g.beginPath()
          g.roundRect(x, y, a, b, r)
          g.fill()
        } else g.fillRect(x, y, a, b)
      }
      function line(x, y, a, b, c, l = 1) {
        g.strokeStyle = c
        g.lineWidth = l
        g.beginPath()
        g.moveTo(x, y)
        g.lineTo(a, b)
        g.stroke()
      }
      function circ(x, y, r, c, l = 0) {
        g.beginPath()
        g.arc(x, y, r, 0, tau)
        if (l) {
          g.strokeStyle = c
          g.lineWidth = l
          g.stroke()
        } else {
          g.fillStyle = c
          g.fill()
        }
      }
      function grad(x, y, a, b, ...colors) {
        const t = g.createLinearGradient(x, y, a, b)
        colors.forEach((c, i) => t.addColorStop(i / (colors.length - 1), c))
        return t
      }
      function aura(x, y, r, c, power = 0.3) {
        let t = g.createRadialGradient(x, y, 0, x, y, r)
        t.addColorStop(0, c)
        t.addColorStop(1, 'transparent')
        g.save()
        g.globalAlpha *= power
        g.globalCompositeOperation = 'lighter'
        circ(x, y, r, t)
        g.restore()
      }
      function text(s, x, y, size, color = '#ececff') {
        g.font = 'bold ' + size + 'px Arial'
        g.fillStyle = color
        g.fillText(s, x, y)
      }
      function slit(x, y, a, b, n, v = false, c = '#030512') {
        for (let i = 0; i < n; i++)
          v ? rect(x + (i * a) / n, y, (a / n) * 0.51, b, c) : rect(x, y + (i * b) / n, a, (b / n) * 0.51, c)
      }
      function fan(x, y, r, offset, led = true) {
        const lit = on && led
        g.save()
        g.translate(x, y)
        g.scale(r / 60, r / 60)
        rect(-61, -61, 122, 122, grad(-55, -55, 55, 55, edge, dark, metal), 10)
        for (let i of [-54, 54])
          for (let j of [-54, 54]) {
            circ(i, j, 3.5, '#101022')
            circ(i, j, 1.8, '#67687c')
          }
        circ(0, 0, 59, '#070712')
        const ring = lit
          ? grad(-48, -51, 45, 42, col(offset - 72), col(offset, 78), col(offset + 67), col(offset + 89))
          : '#404354'
        if (lit) aura(0, 0, 84, col(offset), 0.64)
        circ(0, 0, 53, ring, 6)
        circ(0, 0, 57, lit ? '#fff9' : '#676979', 1)
        const blade = grad(0, -51, 0, -9, lit ? col(offset, 72) : '#797d92', '#34374b', '#111424')
        g.save()
        g.rotate(time * 2.4 + offset)
        for (let i = 0; i < 9; i++) {
          g.rotate(tau / 9)
          g.beginPath()
          g.moveTo(-8, -12)
          g.bezierCurveTo(-34, -39, -16, -52, 14, -46)
          g.quadraticCurveTo(3, -32, 9, -11)
          g.closePath()
          g.fillStyle = blade
          g.fill()
        }
        g.restore()
        circ(0, 0, 16, grad(-11, -12, 11, 12, '#8991b0', '#262738', '#090b1a'))
        circ(0, 0, 14, ring, 1.5)
        for (let i = -1; i < 2; i++) line(i * 4 - 2, 4, i * 4 + 2, -4, 'white', 2)
        if (lit) {
          circ(0, 0, 51, '#fff8', 1.6)
          aura(0, 0, 72, col(offset), 0.24)
        }
        g.restore()
      }
      function plane(x, y, z, type, a, b, paint) {
        const [u, v] = proj(x, y, z),
          k = scale
        if (type === 0) g.setTransform(C * k, S * U * k, 0, V * k, u, v)
        if (type === 1) g.setTransform(-S * k, C * U * k, 0, V * k, u, v)
        if (type === 2) g.setTransform(C * k, S * U * k, -S * k, C * U * k, u, v)
        g.translate(-a / 2, -b / 2)
        paint(a, b)
      }
      let dx = 0,
        dy = 0,
        dz = 0,
        flash = 0
      function part(i, x, y, z) {
        let f = anim ? 1 - ease(clamp((now - started[i]) / 560, 0, 1)) : 0
        dx = x * split + f * (x || -46)
        dy = y * split + f * (y || -85)
        dz = z * split + f * (i === 0 ? 0 : 230)
        flash = focus === i ? 0.62 : anim && flashes[i] ? Math.max(0, 1 - (now - flashes[i]) / 1250) : 0
      }
      function box(x, y, z, a, b, d, base = metal, front, side, top) {
        x += dx
        y += dy
        z += dz
        function paint(fn, light) {
          return (w, h) => {
            rect(-0.18, -0.18, w + 0.36, h + 0.36, base)
            rect(0, 0, w, h, light)
            if (fn) fn(w, h)
            g.lineWidth = 0.85
            g.strokeStyle = '#f0f4ff30'
            g.strokeRect(0, 0, w, h)
            if (flash > 0) {
              g.save()
              g.globalAlpha = flash * 0.36
              rect(0, 0, w, h, glow)
              g.restore()
              g.save()
              g.globalAlpha = flash
              g.strokeStyle = '#efeaff'
              g.lineWidth = 2.7
              g.strokeRect(0, 0, w, h)
              g.restore()
            }
          }
        }
        plane(x, y + (U >= 0 ? -b : b) / 2, z, 2, a, d, paint(top, '#dce5ff35'))
        plane(x + (S > 0 ? a : -a) / 2, y, z, 1, d, b, paint(side, '#03061946'))
        plane(x, y, z + (C >= 0 ? d : -d) / 2, 0, a, b, paint(front, '#fff0'))
      }
      // Backplate, feet and rails
      part(0, 0, -8, -50)
      for (let i of [-1, 1]) for (let j of [-1, 1]) box(i * (X - 34), Y + 9, j * 78, 40, 19, 38, '#181727')
      const back = () =>
        box(0, 0, -Z, 2 * X, 2 * Y, 9, metal, (a, b) => {
          rect(9, 9, a - 18, b - 18, grad(0, 0, a, b, dark, metal, dark))
          if (C < 0) {
            slit(29, 54, 72, b - 106, 24, true)
            text('B Y T E B A Y', a - 135, b - 38, 14, ice ? '#565866' : 'white')
          } else {
            for (let i = 0; i < 4; i++) rect(a - 77, 32 + i * 73, 34, 46, '#0c0d1a', 10)
            if (on) aura(a * 0.6, b * 0.4, 240, glow, 0.29)
          }
        })
      const rear = () =>
        box(-X + 4, 0, 0, 8, Y * 2, 215, dark, null, (a, b) => {
          slit(20, 17, 170, 125, 27)
          slit(26, 160, 150, 124, 14)
          rect(22, b - 59, 43, 32, '#080917')
        })
      if (C >= 0) back()
      if (S >= 0) rear()
      box(0, Y - 6, 0, X * 2, 12, Z * 2, metal)
      const mx = -X + (mb === 0 ? 172 : 148),
        my = -Y + 168,
        bw = mb === 0 ? 303 : 260,
        bh = mb === 0 ? 270 : 234
      const ax = -X + 147,
        ay = -Y + 134
      function board() {
        part(1, -2, -24, 52)
        box(mx, my, -86, bw, bh, 16, '#191d29', (a, b) => {
          for (let j = 0; j < 32; j++) {
            let x = 4 + ((j * 17) % (a - 48)),
              y = 16 + ((j * 37) % (b - 67))
            line(x, y, x + 31, y + 31, '#45455a', 1)
            line(x + 31, y + 31, x + 31, y + 51, '#45455a', 1)
            rect(x, y, 9, 7, '#090909')
            rect(x + 1, y, 6, 1, '#7f8492')
          }
          for (let i = 0; i < 3; i++) rect(20, 155 + i * 28, a - 46, 7, '#656779')
          for (let i = 0; i < 4; i++) rect(162 + i * 14, 20, 9, 125, '#070816')
          rect(10, 8, 48, 129, grad(0, 0, 67, 144, '#575b76', '#15192b', '#5f6275'))
          slit(14, 12, 38, 40, 10, true)
          rect(64, 9, 91, 26, '#444557')
          slit(67, 10, 83, 22, 14, true)
          text(['AXIS', 'PULSE', 'AXIS M'][mb], 16, 97, 10)
          text('PCIe   /   4.0', a - 93, b - 17, 9)
          if (on) line(14, 77, 52, 59, col(-36), 4)
        })
        part(2, 25, -92, 131)
        box(ax, ay, -63, 68, 68, 17, '#7a8892', () => {
          rect(3, 3, 62, 62, grad(0, 0, 60, 60, 'white', '#8b9bb6'))
          text(cpu === 2 ? 'CORE' : 'RYZEN', 10, 31, 12, '#23253a')
          text(['7600', '7700X', '14400F'][cpu], 12, 45, 9, '#33384e')
        })
        part(4, 118, -45, 130)
        const n = ram === 1 ? 4 : 2
        for (let j = 0; j < n; j++)
          box(ax + 57 + j * (n === 2 ? 28 : 14), ay, -47, 11, 126, 57, ram === 2 ? '#666775' : dark, () => {
            if (on) {
              rect(1, 1, 9, 124, grad(0, 0, 0, 125, col(-100), col(13), col(106)), 3)
              line(5, 4, 5, 122, '#fff9', 2)
              aura(5, 68, 81, col(34), 0.27)
            } else slit(2, 5, 7, 115, 12)
          })
        part(5, 98, 42, 160)
        box(ax + 32, ay + 75, -53, 100, 17, 17, '#505670', () => {
          rect(4, 2, 88, 13, '#202435')
          slit(8, 3, 29, 10, 7, true)
          text(['1 TB', '2 TB', '4 TB'][disk], 56, 12, 10)
        })
      }
      function cooling() {
        part(3, -40, -66, 240)
        if (cool === 1)
          box(
            ax,
            ay,
            -4,
            106,
            106,
            132,
            '#262a3b',
            () => fan(53, 53, 51, 112),
            (_, b) => slit(3, 1, 125, b - 4, 24),
          )
        else {
          const rr = cool === 2 ? 146 : 121
          box(
            -18,
            -Y + 26,
            0,
            rr * 2,
            35,
            rr,
            metal,
            (a, b) => {
              slit(2, 2, a - 4, b - 4, 76, true)
              if (on) rect(6, b - 6, a - 12, 3, col(13))
            },
            null,
            () => {
              for (let j = 0; j < 2; j++) fan(rr * (j + 0.5), rr / 2, rr / 2 - 2, j * 44)
            },
          )
          plane(ax + dx, ay + dy, 2 + dz, 0, 0, 0, () => {
            for (let j = 0; j < 2; j++) {
              g.beginPath()
              g.moveTo(-22 + j * 15, -29)
              g.bezierCurveTo(-108 + j * 6, -132, 51, -35, 104 + j * 15, -92)
              g.strokeStyle = '#070814'
              g.lineWidth = 13
              g.stroke()
              g.strokeStyle = '#797a954f'
              g.lineWidth = 6
              g.stroke()
            }
          })
          box(ax, ay, -26, 86, 86, 68, '#262938', () => {
            circ(43, 43, 41, grad(0, 0, 90, 90, '#9598ba', '#262838', '#030510'))
            circ(43, 43, 35, '#0e0d1e')
            circ(43, 43, 34, on ? grad(0, 7, 80, 76, col(25), '#fdfaff', col(-70)) : '#55586f', 5)
            if (on) aura(43, 43, 60, glow, 0.32)
            text(['R5', 'R7', 'i5'][cpu], 29, 51, 21)
          })
        }
      }
      function graphics() {
        part(6, -55, 54, 199)
        const length = [305, 235, 340][gpu],
          gy = ay + 123
        box(
          -X + 16 + length / 2,
          gy,
          2,
          length,
          61,
          153,
          '#252738',
          (a, b) => {
            rect(1, 2, a - 2, b - 4, grad(0, 0, a, b, '#38394a', '#151623', '#0d101b', '#515468'))
            slit(9, 7, 44, 45, 11, true, '#070817')
            slit(a - 49, 6, 40, 43, 10, true)
            text('GEFORCE  ' + inventory[6][gpu][0], 66, 35, 15)
            if (on) {
              rect(2, 52, a - 5, 4, grad(0, 0, a, 0, col(-64), col(13), col(86)))
              aura(a - 45, 56, 106, col(-10), 0.38)
            }
            line(a - 99, 0, a - 74, 22, '#696d87', 2)
          },
          (a, b) => slit(3, 3, a - 6, b - 6, 26, true),
          (a, b) => {
            rect(2, 2, a - 4, b - 4, '#191b28')
            for (let i = 0; i < (gpu === 1 ? 2 : 3); i++) {
              let d = a / (gpu === 1 ? 2 : 3)
              fan(d * (i + 0.5), b / 2, d * 0.45, i * 18, false)
            }
          },
        )
      }
      function power() {
        part(7, 15, 136, 88)
        box(-X + 105, Y - 50, -4, 180, 86, 176, '#141625', (a, b) => {
          slit(7, 7, 61, 70, 13)
          text(['750 W', '550 W', '1000 W'][psu], 88, 51, 21)
        })
      }
      function front() {
        part(0, 0, -8, -50)
        box(X - 12, 0, 0, 24, 2 * Y, Z * 2, metal, null, (a, b) => {
          rect(6, 6, a - 12, b - 12, grad(0, 0, a, b, '#121523', '#292b40', '#0d0e1c'))
          const n = compact ? 2 : 3,
            r = compact ? 84 : 66
          for (let j = 0; j < n; j++) fan(a / 2, b / 2 + (j - (n - 1) / 2) * (r * 2 + 7), r, -49 + j * 58)
          rect(0, 0, a, b, grad(0, 0, a, b, '#bbcfff30', '#eee0', '#606bfd13'))
          if (on) {
            rect(5, 5, 3, b - 10, col(55))
            rect(a - 9, 5, 3, b - 10, col(-80))
          }
        })
      }
      if (S < 0) front()
      if (C >= 0) {
        board()
        power()
        const liftCooler = focus === 2 || focus === 1 || (anim && flashes[2] && now - flashes[2] < 700)
        if (liftCooler) {
          g.save()
          g.globalAlpha = 0.19
        }
        cooling()
        if (liftCooler) g.restore()
        graphics()
      } else {
        graphics()
        power()
        cooling()
        board()
      }
      part(0, 0, -8, -50)
      if (C >= 0) {
        const sh = compact ? 62 : 94
        g.save()
        g.globalAlpha = focus === 7 ? 0.1 : 1 - 0.87 * split
        box(-6, Y - sh / 2 - 6, Z - 10, X * 2 - 20, sh, 8, metal, (a, b) => {
          rect(0, 0, a, b, grad(0, 0, a, b, ice ? '#ffffff' : '#414258', metal, dark))
          slit(a * 0.56, 9, a * 0.39, b - 16, 36, true, dark)
          text('N O V A    /   ' + ['750', '550', '1000'][psu], 18, b * 0.63, 15, ice ? '#30334b' : '#e8e9ff')
          if (on) {
            rect(0, 1, a, 4, grad(0, 0, a, 0, col(77), col(-27), col(-92)))
            aura(a * 0.24, 8, 135, col(46), 0.19)
          }
        })
        g.restore()
        if (split < 0.9)
          plane(0 + dx, dy, Z + dz, 0, X * 2, Y * 2 - sh, (a, b) => {
            g.save()
            g.globalAlpha = (1 - split) * 0.78
            g.translate(0, -sh * 0.5)
            rect(0, 0, a, b, grad(0, 0, a, b, '#d4ebff4a', '#b6d7ff05', '#abbeff23', '#eee0', '#e6faff19'))
            for (let i of [13, a - 14])
              for (let j of [13, b - 13]) {
                circ(i, j, 5, '#252638')
                circ(i - 1, j - 1, 2, '#c2c7e0')
              }
            g.restore()
          })
      } else back()
      if (S >= 0) front()
      else rear()
      part(0, 0, -8, -50)
      box(0, -Y + 4, 0, 2 * X, 10, Z * 2, metal, null, null, (a, b) => {
        rect(1, 1, a - 2, b - 2, grad(0, 0, a, b, edge, metal))
        rect(18, 17, a - 89, b - 34, dark, 7)
        slit(21, 20, a - 95, b - 40, 58, true, metal)
        if (on && cool !== 1) {
          aura(100, 103, 104, col(0), 0.34)
          aura(240, 103, 99, col(37), 0.35)
        }
        circ(a - 37, 45, 12, dark)
        circ(a - 37, 45, 10, on ? glow : edge, 3)
        for (let j = 0; j < 3; j++) rect(a - 42, 86 + j * 33, 10, 21, '#080915', 2)
      })
      g.resetTransform()
    }
    const ro = new ResizeObserver(fit)
    ro.observe(node)
    fit()
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      dirty = true
    })
    io.observe(node)
    node.invalidate = () => {
      dirty = true
    }
    if (!mini) {
      node.onpointerdown = (e) => {
        node.setPointerCapture(e.pointerId)
        drag = [e.clientX, e.clientY, goal, tilt]
      }
      node.onpointermove = (e) => {
        if (drag) {
          goal = drag[2] + ((drag[0] - e.clientX) * 5) / node.clientWidth
          tilt = clamp(drag[3] + ((e.clientY - drag[1]) * 1.7) / node.clientHeight, -0.12, 1.1)
          dirty = true
        }
      }
      node.onpointerup = node.onpointercancel = () => {
        drag = null
      }
      node.ondblclick = () => {
        goal = 0.62
        tilt = 0.245
        dirty = true
      }
      node.onkeydown = (e) => {
        if (e.key.startsWith('Arrow')) {
          e.preventDefault()
          goal += e.key == 'ArrowRight' ? 0.25 : e.key == 'ArrowLeft' ? -0.25 : 0
          tilt = clamp(tilt + (e.key === 'ArrowUp' ? 0.13 : e.key === 'ArrowDown' ? -0.13 : 0), -0.12, 1.1)
          dirty = true
        }
      }
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
    }
  }, [])
  useEffect(() => {
    canvas.current.invalidate?.()
  }, [build, motion, expanded, replay, reset, spin, focus])
  return (
    <canvas
      ref={canvas}
      className="tower"
      tabIndex={mini ? -1 : 0}
      role="img"
      aria-label={
        mini ? 'Custom RGB computer' : '3D PC. Drag or use arrow keys to rotate. Double-click to reset.'
      }
    />
  )
}
