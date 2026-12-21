import { useEffect, useRef, useState } from 'react'
import { Layers, Pause, Play, RotateCcw } from 'lucide-react'
import { clamp, defaultView, paintKeyboard } from './keyboard'

// The view is mutable inside the render loop. React owns the controls/theme,
// but never re-renders the component for every drag or animation frame.
export default function KeyboardViewer({ theme, poster }) {
  const canvas = useRef(null)
  const controller = useRef(null)
  const [lift, setLift] = useState(false)
  const [motion, setMotion] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [unavailable, setUnavailable] = useState(false)
  const options = useRef({ theme, lift, motion })
  options.current = { theme, lift, motion }

  useEffect(() => {
    const node = canvas.current
    const ctx = node?.getContext('2d')
    if (!ctx) {
      setUnavailable(true)
      return
    }
    let frame = 0, visible = true, dragging = null, dirty = true, last = 0, time = 0
    const view = { ...defaultView, lift: 0 }
    const target = { ...defaultView }
    const preference = matchMedia('(prefers-reduced-motion: reduce)')
    function draw(now) {
      frame = 0
      if (!visible || document.hidden) return
      const { theme, lift, motion } = options.current
      const reduce = preference.matches
      const animate = motion
      const elapsed = last ? Math.min(45, now - last) : 16
      last = now
      const blend = reduce ? 1 : 1 - Math.pow(.8, elapsed / 16)
      view.yaw += (target.yaw - view.yaw) * blend
      view.pitch += (target.pitch - view.pitch) * blend
      view.lift += (Number(lift) - view.lift) * blend
      if (animate) time += elapsed / 1000
      if (dirty || animate || Math.abs(target.yaw - view.yaw) + Math.abs(target.pitch - view.pitch) + Math.abs(Number(lift) - view.lift) > .001) {
        dirty = false
        paintKeyboard(ctx, node.width, node.height, { ...view, theme, time, motion: animate })
      }
      if (animate || Math.abs(target.yaw - view.yaw) + Math.abs(target.pitch - view.pitch) + Math.abs(Number(lift) - view.lift) > .001) schedule()
    }
    function schedule() {
      if (!frame && visible && !document.hidden) frame = requestAnimationFrame(draw)
    }
    function invalidate() { dirty = true; schedule() }
    function resize() {
      const { width, height } = node.getBoundingClientRect()
      const ratio = Math.min(2, window.devicePixelRatio || 1)
      node.width = Math.max(1, Math.round(width * ratio))
      node.height = Math.max(1, Math.round(height * ratio))
      invalidate()
    }
    function reset() { Object.assign(target, defaultView); invalidate() }
    function down(event) {
      if (event.button !== 0 || dragging) return
      node.setPointerCapture(event.pointerId)
      dragging = { id: event.pointerId, x: event.clientX, y: event.clientY, ...target }
      node.classList.add('dragging')
    }
    function move(event) {
      if (!dragging || event.pointerId !== dragging.id) return
      const bounds = node.getBoundingClientRect()
      target.yaw = dragging.yaw + (event.clientX - dragging.x) / Math.max(1, bounds.width) * 3.7
      target.pitch = clamp(dragging.pitch + (event.clientY - dragging.y) / Math.max(1, bounds.height) * 1.3, .14, 1.23)
      invalidate()
    }
    function end(event) {
      if (!dragging || event.pointerId !== dragging.id) return
      dragging = null
      node.classList.remove('dragging')
    }
    function keyboard(event) {
      if (event.key === 'Home') { event.preventDefault(); reset(); return }
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
      event.preventDefault()
      if (event.key === 'ArrowLeft') target.yaw -= .2
      if (event.key === 'ArrowRight') target.yaw += .2
      if (event.key === 'ArrowUp') target.pitch = clamp(target.pitch - .16, .14, 1.23)
      if (event.key === 'ArrowDown') target.pitch = clamp(target.pitch + .16, .14, 1.23)
      invalidate()
    }

    const listener = { pointerdown: down, pointermove: move, pointerup: end, pointercancel: end,
      lostpointercapture: end, dblclick: reset, keydown: keyboard }
    for (const [name, handler] of Object.entries(listener)) node.addEventListener(name, handler)
    const size = new ResizeObserver(resize)
    size.observe(node)
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (visible) invalidate()
      else { if (frame) cancelAnimationFrame(frame); frame = 0; last = 0 }
    })
    intersection.observe(node)
    document.addEventListener('visibilitychange', invalidate)
    function preferenceChange() { if (preference.matches) setMotion(false); invalidate() }
    preference.addEventListener('change', preferenceChange)
    controller.current = { reset, invalidate }
    resize()
    return () => {
      controller.current = null
      cancelAnimationFrame(frame)
      size.disconnect()
      intersection.disconnect()
      document.removeEventListener('visibilitychange', invalidate)
      preference.removeEventListener('change', preferenceChange)
      for (const [name, handler] of Object.entries(listener)) node.removeEventListener(name, handler)
    }
  }, [])

  useEffect(() => controller.current?.invalidate(), [theme, lift, motion])
  return <>
    <div className="keyboard-stage">
      {unavailable ? <img src={poster} alt="Orbit 75 keyboard concept"/> :
        <canvas ref={canvas} className="keyboard-canvas" role="img" tabIndex={0}
          aria-label="3D Orbit 75 keyboard. Drag or use arrow keys to rotate. Double-click or press Home to reset."/>}
    </div>
    {!unavailable && <div className="keyboard-view-actions">
      <button type="button" aria-pressed={lift} onClick={() => setLift(value => !value)}>
        <Layers size={16}/>{lift ? 'Assemble' : 'Lift keys'}
      </button>
      <button type="button" aria-label="Reset keyboard view" onClick={() => controller.current?.reset()}>
        <RotateCcw size={16}/>Reset
      </button>
      <button type="button" aria-label={motion ? 'Pause keyboard motion' : 'Play keyboard motion'} aria-pressed={motion}
        onClick={() => setMotion(value => !value)}>{motion ? <Pause size={16}/> : <Play size={16}/>}</button>
      <span>Drag to rotate</span>
    </div>}
  </>
}
