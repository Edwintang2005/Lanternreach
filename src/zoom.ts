import { useRef, useState } from 'preact/hooks'

export interface Frame { left: number; top: number; width: number; height: number }

const MAX = 4
const SLOP = 8 // pixels a finger may wander and still count as a tap
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/** Pinch, drag and wheel for an SVG. It moves the viewBox directly, so panning doesn't redraw the board. */
export function useZoom(frame: Frame) {
  const svg = useRef<SVGSVGElement>(null)
  const view = useRef({ zoom: 1, x: frame.left + frame.width / 2, y: frame.top + frame.height / 2 })
  const fingers = useRef(new Map<number, { x: number; y: number }>())
  const travel = useRef(0)
  const [zoom, setZoom] = useState(1)

  /** Zooms by `factor`, keeping whatever was under `from` under `to`. */
  const shift = (from: { x: number; y: number }, to: { x: number; y: number }, factor: number) => {
    const box = svg.current!.getBoundingClientRect(), v = view.current
    const fit = Math.min(box.width / frame.width, box.height / frame.height)
    const midX = box.left + box.width / 2, midY = box.top + box.height / 2
    const next = clamp(v.zoom * factor, 1, MAX)
    const w = frame.width / next, h = frame.height / next
    const x = v.x + (from.x - midX) / (fit * v.zoom) - (to.x - midX) / (fit * next)
    const y = v.y + (from.y - midY) / (fit * v.zoom) - (to.y - midY) / (fit * next)
    view.current = {
      zoom: next,
      x: clamp(x, frame.left + w / 2, frame.left + frame.width - w / 2),
      y: clamp(y, frame.top + h / 2, frame.top + frame.height - h / 2),
    }
    svg.current!.setAttribute('viewBox', `${view.current.x - w / 2} ${view.current.y - h / 2} ${w} ${h}`)
    setZoom(next)
  }

  const centre = () => {
    const all = [...fingers.current.values()]
    const x = all.reduce((t, p) => t + p.x, 0) / all.length, y = all.reduce((t, p) => t + p.y, 0) / all.length
    return { x, y, spread: all.length > 1 ? Math.hypot(all[0].x - all[1].x, all[0].y - all[1].y) : 0 }
  }
  const lift = (e: PointerEvent) => { fingers.current.delete(e.pointerId) }

  const gestures = {
    ref: svg,
    onPointerDown(e: PointerEvent) {
      if (e.isPrimary) { fingers.current.clear(); travel.current = 0 }
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    },
    onPointerMove(e: PointerEvent) {
      if (!fingers.current.has(e.pointerId)) return
      const was = centre()
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      const now = centre()
      travel.current += Math.hypot(now.x - was.x, now.y - was.y) + Math.abs(now.spread - was.spread)
      if (travel.current > SLOP) shift(was, now, was.spread && now.spread ? now.spread / was.spread : 1)
    },
    onPointerUp: lift,
    onPointerCancel: lift,
    onPointerLeave: lift,
    // A drag or pinch that ends on a building spot must not build there.
    onClickCapture(e: MouseEvent) { if (travel.current > SLOP) e.stopPropagation() },
    onWheel(e: WheelEvent) {
      e.preventDefault()
      const point = { x: e.clientX, y: e.clientY }
      shift(point, point, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002))) // trackpad pinches arrive as ctrl + wheel
    },
  }
  const step = (factor: number) => {
    const box = svg.current!.getBoundingClientRect(), mid = { x: box.left + box.width / 2, y: box.top + box.height / 2 }
    shift(mid, mid, factor)
  }
  return { gestures, step, zoom, max: MAX }
}
