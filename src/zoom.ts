import { useEffect, useRef, useState } from 'preact/hooks'

export interface Frame { left: number; top: number; width: number; height: number }

const MAX = 4
const SLOP = 8 // pixels a finger may wander and still count as a tap
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/** Pinch, drag and wheel for an SVG. It moves the viewBox directly, so panning doesn't redraw the board. */
export function useZoom(frame: Frame) {
  const svg = useRef<SVGSVGElement>(null)
  const home = { zoom: 1, x: frame.left + frame.width / 2, y: frame.top + frame.height / 2 }
  const view = useRef(home)
  const fingers = useRef(new Map<number, { x: number; y: number }>())
  const travel = useRef(0)
  const [zoom, setZoom] = useState(1)
  const [moved, setMoved] = useState(false)

  const show = (v: typeof home) => {
    const w = frame.width / v.zoom, h = frame.height / v.zoom
    view.current = v
    svg.current!.setAttribute('viewBox', `${v.x - w / 2} ${v.y - h / 2} ${w} ${h}`)
    setZoom(v.zoom)
    setMoved(v.zoom > 1 || Math.hypot(v.x - home.x, v.y - home.y) > 1)
  }

  /** Zooms by `factor`, keeping whatever was under `from` under `to`. */
  const shift = (from: { x: number; y: number }, to: { x: number; y: number }, factor: number) => {
    const box = svg.current!.getBoundingClientRect(), v = view.current
    const fit = Math.min(box.width / frame.width, box.height / frame.height)
    const midX = box.left + box.width / 2, midY = box.top + box.height / 2
    const next = clamp(v.zoom * factor, 1, MAX)
    const x = v.x + (from.x - midX) / (fit * v.zoom) - (to.x - midX) / (fit * next)
    const y = v.y + (from.y - midY) / (fit * v.zoom) - (to.y - midY) / (fit * next)
    // Where there is room to spare, the map can slide until it touches the side.
    const reach = (size: number, room: number) => Math.max(room / (fit * next) - size, size - size / next) / 2
    const dx = reach(frame.width, box.width), dy = reach(frame.height, box.height)
    show({ zoom: next, x: clamp(x, home.x - dx, home.x + dx), y: clamp(y, home.y - dy, home.y + dy) })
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
  // Keeps a map that was moved to one side on screen when there is less room.
  useEffect(() => {
    const watch = new ResizeObserver(([{ contentRect: r }]) => { if (r.width && r.height) step(1) })
    watch.observe(svg.current!)
    return () => watch.disconnect()
  }, [])
  return { gestures, step, zoom, max: MAX, recentre: moved && (() => show(home)) }
}
