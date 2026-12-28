import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type RefObject } from 'react'

export type Release = { x: number, y: number, angle: number }
type Pointer = PointerEvent<HTMLButtonElement>
type Gesture = {
  pointerId: number
  x: number
  y: number
  width: number
  threshold: number
  step: number
  lastX: number
  lastTime: number
  velocity: number
}

export function useCardDrag(
  stack: RefObject<HTMLDivElement | null>,
  enabled: boolean,
  move: (step: number, release: Release) => void,
  flip: () => void,
) {
  const active = useRef<Gesture | null>(null)
  const suppressClick = useRef(false)
  const [preview, setPreview] = useState(0)
  const [returning, setReturning] = useState(false)

  function reset() {
    active.current = null
    setPreview(0)
    setReturning(false)
  }

  function cancel() {
    const gesture = active.current
    active.current = null
    if (!gesture?.step) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) reset()
    else setReturning(true)
  }

  useEffect(() => {
    window.addEventListener('blur', cancel)
    return () => window.removeEventListener('blur', cancel)
  }, [])

  function start(e: Pointer) {
    if (!e.isPrimary) {
      cancel()
      return
    }
    if (e.button !== 0 || !stack.current) return
    reset()
    suppressClick.current = false
    const { width, left } = stack.current.getBoundingClientRect()
    stack.current.style.setProperty('--drag-room', left + 'px')
    active.current = {
      pointerId: e.pointerId, x: e.clientX, y: e.clientY, width,
      threshold: Math.min(145, Math.max(55, width * .2)), step: 0,
      lastTime: e.timeStamp, lastX: e.clientX, velocity: 0,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function track(e: Pointer) {
    const g = active.current
    if (g?.pointerId !== e.pointerId || !stack.current) return
    const x = e.clientX - g.x
    const y = e.clientY - g.y
    if (!g.step) {
      if (Math.hypot(x, y) < (e.pointerType === 'touch' ? 8 : 5)) return
      suppressClick.current = true
      // A vertical gesture belongs to the page, even when it starts on a card.
      if (!enabled || (e.pointerType === 'touch' && Math.abs(y) > Math.abs(x))) {
        active.current = null
        return
      }
    }
    const step = x === 0 ? g.step || 1 : x < 0 ? 1 : -1
    if (step !== g.step) {
      g.step = step
      setPreview(step)
    }
    const elapsed = e.timeStamp - g.lastTime
    if (elapsed > 0 && e.clientX !== g.lastX) {
      g.velocity = (e.clientX - g.lastX) / elapsed
      g.lastX = e.clientX
      g.lastTime = e.timeStamp
    }
    const angle = Math.max(-5, Math.min(5, x / g.width * 8))
    const lift = Math.min(1, Math.abs(x) / g.threshold)
    // Transform the existing element directly. Only direction changes need React.
    const style = stack.current.style
    style.setProperty('--drag-x', x + 'px')
    style.setProperty('--drag-y', y + 'px')
    style.setProperty('--drag-angle', angle + 'deg')
    style.setProperty('--lift', String(lift))
    return { x, y, angle }
  }

  function end(e: Pointer) {
    const g = active.current
    if (g?.pointerId !== e.pointerId) return
    const point = track(e)
    if (!point) {
      reset()
      return
    }
    const distance = Math.abs(point.x)
    const flick = distance >= 50 && e.timeStamp - g.lastTime < 85 && -g.step * g.velocity > .65
    if (distance >= g.threshold || flick) {
      reset()
      move(g.step, point)
    } else cancel()
  }

  function interrupt(e: Pointer) {
    if (active.current?.pointerId === e.pointerId) cancel()
  }

  function click(e: MouseEvent) {
    // Captured drags can still generate clicks. Keyboard activation has detail 0.
    if (!suppressClick.current || e.detail === 0) flip()
  }

  return {
    preview, returning, reset, cancel, active,
    handlers: {
      onPointerDown: start, onPointerMove: track, onPointerUp: end,
      onPointerCancel: interrupt, onLostPointerCapture: interrupt, onClick: click,
    },
  }
}
