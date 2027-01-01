// Geometry of the maps. Pointy-top hexes of side 1, x right, y down, around an open Eye at 0,0.
export interface Hex { x: number; y: number; verts: number[] }
export interface Vert { x: number; y: number; hexes: number[]; edges: number[] }
export interface Edge { a: number; b: number; x: number; y: number; hexes: number[] }

const S3 = Math.sqrt(3)
const ring: [number, number][] = []
for (let q = -2; q <= 2; q++)
  for (let r = -2; r <= 2; r++)
    if (Math.abs(q + r) <= 2 && (q || r)) ring.push([q, r]) // the middle is open sky: the Eye
const arms: [number, number][] = [[2, 1], [1, -3], [-3, 2]]

const row = (r: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i): [number, number] => [from + i, r])
const drift = [...row(-1, -2, 3), ...row(0, -3, 3), ...row(1, -3, 2)].filter(([q, r]) => q || r)

function lay(cells: [number, number][]) {
  const HEXES: Hex[] = []
  const VERTS: Vert[] = []
  const EDGES: Edge[] = []
  const vertAt = new Map<string, number>()
  const edgeAt = new Map<string, number>()

  for (const [q, r] of cells) {
    const h = HEXES.length
    const x = S3 * (q + r / 2), y = 1.5 * r
    const verts = Array.from({ length: 6 }, (_, i) => {
      const a = ((60 * i - 30) * Math.PI) / 180
      const vx = x + Math.cos(a), vy = y + Math.sin(a)
      const key = `${Math.round(vx * 100)},${Math.round(vy * 100)}`
      let v = vertAt.get(key)
      if (v === undefined) {
        v = VERTS.length
        vertAt.set(key, v)
        VERTS.push({ x: vx, y: vy, hexes: [], edges: [] })
      }
      VERTS[v].hexes.push(h)
      return v
    })
    verts.forEach((a, i) => {
      const b = verts[(i + 1) % 6]
      const key = a < b ? `${a}-${b}` : `${b}-${a}`
      let e = edgeAt.get(key)
      if (e === undefined) {
        e = EDGES.length
        edgeAt.set(key, e)
        EDGES.push({ a, b, x: (VERTS[a].x + VERTS[b].x) / 2, y: (VERTS[a].y + VERTS[b].y) / 2, hexes: [] })
        VERTS[a].edges.push(e)
        VERTS[b].edges.push(e)
      }
      EDGES[e].hexes.push(h)
    })
    HEXES.push({ x, y, verts })
  }

  const across = (e: number, v: number) => (EDGES[e].a === v ? EDGES[e].b : EDGES[e].a)

  /** Outer shoreline, in walking order. Edges around the Eye are not shore. */
  const COAST: number[] = (() => {
    const shore = new Set(EDGES.flatMap((e, i) => (e.hexes.length === 1 && Math.hypot(e.x, e.y) > 1 ? [i] : [])))
    const path: number[] = []
    let e = [...shore][0], v = EDGES[e].b
    while (shore.delete(e)) {
      path.push(e)
      const next = VERTS[v].edges.find((n) => shore.has(n))
      if (next === undefined) break
      e = next
      v = across(e, v)
    }
    return path
  })()
  return { HEXES, VERTS, EDGES, COAST, across }
}

export const MAPS = {
  reach: { name: 'Lanternreach', note: '21 islands in a pinwheel', ...lay([...ring, ...arms]) },
  drift: { name: 'Long Drift', note: '18 islands in a wide chain', ...lay(drift) },
}
export type MapId = keyof typeof MAPS
