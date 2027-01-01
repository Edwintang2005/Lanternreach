// Geometry of the maps. Pointy-top hexes of side 1, x right, y down, around an open Eye at 0,0.
export interface Hex { x: number; y: number; verts: number[] }
export interface Vert { x: number; y: number; hexes: number[]; edges: number[] }
export interface Edge { a: number; b: number; x: number; y: number; hexes: number[] }

const S3 = Math.sqrt(3)
type Cell = [number, number]
const row = (r: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i): Cell => [from + i, r])
/** Steps from the Eye. */
const far = ([q, r]: Cell) => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r))
/** Every cell up to `n` steps from the Eye. */
const disc = (n: number) => Array.from({ length: 2 * n + 1 }, (_, i) => row(0, -n, n).map(([r]): Cell => [i - n, r])).flat().filter((c) => far(c) <= n)

const arms: Cell[] = [[2, 1], [1, -3], [-3, 2]]
const sixArms: Cell[] = [[3, 0], [2, 1], [0, 3], [-1, 3], [-3, 3], [-3, 2], [-3, 0], [-2, -1], [0, -3], [1, -3], [3, -3], [3, -2]]
// Rows of 3-4-5-6-5-4-3. Its two deserts are the Eye and a gap three steps west, so every spot for a town or road is still there.
const great = [...row(-3, -1, 1), ...row(-2, -2, 1), ...row(-1, -3, 1), [-4, 0] as Cell, ...row(0, -2, 1), ...row(1, -4, 0), ...row(2, -4, -1), ...row(3, -4, -2)]
const drift = [...row(-1, -2, 3), ...row(0, -3, 3), ...row(1, -3, 2)]
const moth = [...row(-2, -2, -1), ...row(-2, 3, 4), ...row(-1, -2, 3), ...row(0, -2, 2), ...row(1, -3, 2), ...row(2, -4, -3), ...row(2, 1, 2)]
const halo = disc(3).filter((c) => far(c) > 1)
const crescent: Cell[] = [...halo.filter(([q, r]) => q + r / 2 <= 1), [-4, 0]]
const lace = disc(3).filter((c) => far(c) !== 2 || (c[0] && c[1] && c[0] + c[1]))

function lay(cells: Cell[]) {
  const HEXES: Hex[] = []
  const VERTS: Vert[] = []
  const EDGES: Edge[] = []
  const vertAt = new Map<string, number>()
  const edgeAt = new Map<string, number>()

  for (const [q, r] of cells) {
    if (!q && !r) continue // the middle is open sky: the Eye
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

  /** Outer shoreline, in walking order. It is the longest shore: the others run around gaps in the land. */
  const COAST: number[] = (() => {
    const shore = new Set(EDGES.flatMap((e, i) => (e.hexes.length === 1 ? [i] : [])))
    let longest: number[] = []
    for (const start of shore) {
      const path: number[] = []
      let e: number | undefined = start, v = EDGES[start].b
      while (e !== undefined) {
        path.push(e)
        shore.delete(e)
        e = VERTS[v].edges.find((n) => shore.has(n))
        if (e !== undefined) v = across(e, v)
      }
      if (path.length > longest.length) longest = path
    }
    return longest
  })()
  return { HEXES, VERTS, EDGES, COAST, across }
}

/** `seats` is the most players a map has room for, and `supply` the bank that suits it. */
export const MAPS = {
  reach: { name: 'Lanternreach', note: 'A pinwheel with three short arms.', seats: 4, supply: 20, ...lay([...disc(2), ...arms]) },
  first: { name: 'First Isle', note: 'The classic island layout, with the Eye for its desert.', seats: 4, supply: 19, ...lay(disc(2)) },
  drift: { name: 'Long Drift', note: 'A long, thin chain. Roads meet early.', seats: 4, supply: 20, ...lay(drift) },
  crescent: { name: 'Crescent', note: 'A moon around a wide bay. The tips are far apart.', seats: 4, supply: 20, ...lay(crescent) },
  moth: { name: 'Lantern Moth', note: 'Two broad wings that only meet beside the Eye.', seats: 4, supply: 22, ...lay(moth) },
  great: { name: 'Great Isle', note: 'The classic layout for five or six, with two gaps for its deserts.', seats: 6, supply: 24, ...lay(great) },
  winds: { name: 'Six Winds', note: 'A great wheel with an arm for everyone.', seats: 6, supply: 30, ...lay([...disc(2), ...sixArms]) },
  halo: { name: 'Halo', note: 'A ring of islands around a huge gap. No short cuts.', seats: 6, supply: 30, ...lay(halo) },
  lace: { name: 'Skylace', note: 'A net of islands full of holes, with many ways through.', seats: 6, supply: 30, ...lay(lace) },
}
export type MapId = keyof typeof MAPS
