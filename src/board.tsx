import type { ComponentChildren } from 'preact'
import { useMemo, useRef } from 'preact/hooks'
import { MAPS } from '../shared/board.ts'
import type { MapId } from '../shared/board.ts'
import { RES, pips } from '../shared/engine.ts'
import type { View } from '../shared/engine.ts'
import { Mark } from './icons.tsx'
import { useZoom } from './zoom.ts'
import type { Frame } from './zoom.ts'

// Chosen to stay apart for people with red-green colour blindness too.
export const COLOURS = ['#f4523f', '#2387f0', '#1f6b34', '#7c3fe0', '#c43a96', '#12b0b0']
const PX = 100, PY = 86
const at = (p: { x: number; y: number }): [number, number] => [Math.round(p.x * PX), Math.round(p.y * PY)]
const move = ([x, y]: [number, number]) => `translate(${x} ${y})`

const corner = (i: number, k = 0.93) => {
  const a = ((60 * i - 30) * Math.PI) / 180
  return [Math.cos(a) * PX * k, Math.sin(a) * PY * k] as const
}
const TOP = `M${[0, 1, 2, 3, 4, 5].map((i) => corner(i).map(Math.round).join(' ')).join('L')}Z`
// Front cliff: down the right side, along a ragged keel, up the left.
const CLIFF = 'M-81 40 0 80 81 40 79 62 66 74 58 92 41 90 30 112 14 108 2 134-12 112-26 116-38 94-56 98-64 76-78 66Z'
const CLIFF_SHADE = 'M0 80 81 40 79 62 66 74 58 92 41 90 30 112 14 108 2 134Z'

const LAND = [
  { top: ['#4fc79a', '#1f8472'], rim: '#a5f0c4', rock: ['#7c5a86', '#4a3166'] },
  { top: ['#ffc4de', '#dd7fb8'], rim: '#ffeaf4', rock: ['#a7689b', '#5f3a75'] },
  { top: ['#ffe07a', '#eaa52e'], rim: '#fff6c4', rock: ['#b47a52', '#6d4055'] },
  { top: ['#f29a68', '#c35a3e'], rim: '#ffcfa6', rock: ['#a04f48', '#5b2c4c'] },
  { top: ['#c4ecff', '#74a9ea'], rim: '#ffffff', rock: ['#7486c8', '#43407f'] },
]

// Props stand on these spots, back to front, leaving the middle clear for the number.
const BACK = [[-4, -44], [32, -36], [-38, -32], [60, 0], [-61, 4]]
const FRONT = [[-42, 37], [43, 38], [-16, 55], [18, 57]]

const Defs = () => (
  <defs>
    {LAND.map((l, i) => (
      <>
        <linearGradient id={`top${i}`} x1="0" y1="0" x2=".3" y2="1"><stop stop-color={l.top[0]} /><stop offset="1" stop-color={l.top[1]} /></linearGradient>
        <linearGradient id={`rock${i}`} x1="0" y1="0" x2="0" y2="1"><stop stop-color={l.rock[0]} /><stop offset="1" stop-color={l.rock[1]} /></linearGradient>
      </>
    ))}
    <radialGradient id="glow"><stop stop-color="#fff3b0" stop-opacity=".95" /><stop offset=".35" stop-color="#ffc24d" stop-opacity=".5" /><stop offset="1" stop-color="#ff9d3c" stop-opacity="0" /></radialGradient>
    <radialGradient id="ice"><stop stop-color="#e9fbff" stop-opacity=".9" /><stop offset="1" stop-color="#9fdcff" stop-opacity="0" /></radialGradient>
    <radialGradient id="shade"><stop stop-color="#2d1747" stop-opacity=".42" /><stop offset="1" stop-color="#2d1747" stop-opacity="0" /></radialGradient>
    <radialGradient id="eye"><stop stop-color="#fff2dc" /><stop offset=".55" stop-color="#ffc9a8" stop-opacity=".75" /><stop offset="1" stop-color="#ffc9a8" stop-opacity="0" /></radialGradient>
    <linearGradient id="beam"><stop stop-color="#ffe9a0" stop-opacity=".75" /><stop offset="1" stop-color="#ffe9a0" stop-opacity="0" /></linearGradient>
    <linearGradient id="stone"><stop stop-color="#fff8ea" /><stop offset="1" stop-color="#d3bfcf" /></linearGradient>
    <linearGradient id="cloud" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#7a6a9e" /><stop offset="1" stop-color="#352552" /></linearGradient>
    <radialGradient id="token" cy=".35"><stop stop-color="#5b3f86" /><stop offset="1" stop-color="#2c1a48" /></radialGradient>

    <g id="p0">
      <ellipse cy="1" rx="19" ry="6" fill="url(#shade)" />
      <path d="M-3 1-2-20h5L5 1z" fill="#5d3b57" />
      <path d="M-20-16c-3-9 4-14 8-14-1-10 6-16 13-16s13 6 12 15c6 1 10 7 7 14-4 9-36 10-40 1z" fill="#146a63" />
      <path d="M-18-20c-1-7 4-10 8-10-1-9 5-15 11-15 5 0 9 3 10 8-9-3-15 2-15 9-6-1-12 2-14 8z" fill="#3fb88d" />
      <circle cx="-8" cy="-15" r="7" fill="url(#glow)" /><circle cx="9" cy="-20" r="8" fill="url(#glow)" />
      <path d="M-8-19c-2 3-3 4-3 5a3 3 0 0 0 6 0c0-1-1-2-3-5zM9-25c-2 4-3 5-3 6a3.2 3.2 0 0 0 6 0c0-1-1-2-3-6z" fill="#ffb02e" />
    </g>
    <g id="q0">
      <ellipse cy="1" rx="12" ry="4" fill="url(#shade)" />
      <path d="M-11-2c-1-8 4-12 10-12s12 5 11 11c-1 5-20 6-21 1z" fill="#1b7a6c" /><path d="M-9-5c0-5 4-8 9-8 2 0 4 1 5 2-6 0-9 3-14 6z" fill="#57cf9d" />
      <circle cx="2" cy="-5" r="2.4" fill="#ffc14a" />
    </g>
    <g id="p1">
      <ellipse cy="1" rx="17" ry="5" fill="url(#shade)" />
      <path d="M0 1C1-12-2-20 4-32M0-10c-4-5-8-6-11-12" fill="none" stroke="#8a4a7e" stroke-width="3" stroke-linecap="round" />
      <path d="M-6-31C-4-41 6-45 13-40c8 0 10 9 4 13C11-22-5-22-6-31z" fill="#c35197" /><path d="M-4-33c2-7 9-10 15-7-5 1-8 5-15 7z" fill="#ff9fd0" />
      <ellipse cx="-11" cy="-15" rx="6" ry="9" fill="#fff6fb" /><path d="M-17-17c4 3 8 3 12 0M-16-12c3 2 7 2 10 0" fill="none" stroke="#e7b4d3" stroke-width="1.6" />
      <ellipse cx="13" cy="-19" rx="5" ry="8" fill="#fff6fb" /><path d="M8-21c3 2 7 2 10 0M9-16c2 2 6 2 8 0" fill="none" stroke="#e7b4d3" stroke-width="1.5" />
    </g>
    <g id="q1">
      <path d="M-7 2c0-6-1-8-3-11M1 2c0-7 1-10 1-15M8 2c0-4 2-6 4-9" fill="none" stroke="#a2568f" stroke-width="1.8" />
      <circle cx="-10" cy="-10" r="3.6" fill="#fff" /><circle cx="2" cy="-14" r="4.2" fill="#fff0c9" /><circle cx="12" cy="-8" r="3.3" fill="#fff" /><circle cx="2" cy="-14" r="1.6" fill="#f09a3a" />
    </g>
    <g id="p2">
      <ellipse cy="1" rx="20" ry="6" fill="url(#shade)" />
      <path d="M-16 0c-3-5-2-9 1-10-2-5 0-9 4-9-1-5 2-8 5-8 1-4 11-4 12 0 4 0 6 4 5 8 4 0 6 4 4 9 3 1 4 5 1 10-6 3-26 3-32 0z" fill="#d98716" />
      <path d="M-16 0c-3-5-2-9 1-10-2-5 0-9 4-9-1-5 2-8 5-8 1-2 3-3 5-3-6 8-9 20-7 31-4 0-7 0-8-1z" fill="#ffc940" />
      <path d="M-14-10c9 3 20 3 29 0M-10-19c6 2 15 2 21 0" fill="none" stroke="#a65d10" stroke-width="1.8" /><path d="M-4 1v-5a4.5 4.5 0 0 1 9 0v5z" fill="#5b2c2c" />
    </g>
    <g id="q2">
      <path d="M-18 1c10 5 26 5 36 0M-15-5c9 4 21 4 30 0" fill="none" stroke="#b8741a" stroke-width="3" stroke-linecap="round" />
      <path d="M-12-3v-6M-4-1v-7M5-1v-7M12-3v-6" stroke="#fff3b0" stroke-width="4" stroke-linecap="round" />
    </g>
    <g id="p3">
      <ellipse cy="1" rx="21" ry="6" fill="url(#shade)" />
      <path d="M-19 1-14-25l6-9 14-2 8 8L19 1C9 5-9 5-19 1z" fill="#a33f33" /><path d="M-19 1-14-25l6-9 8-1-3 38c-6 0-12-1-16-2z" fill="#e97f4f" />
      <path d="M-14-25l6-9 14-2 8 8-13 4z" fill="#ffbd8c" /><path d="M-16-14c10 4 22 4 32-1l1 6c-11 5-24 5-34 1z" fill="#3fb5a2" /><path d="M-16-14c5 2 10 3 15 3l-1 6c-5 0-10-1-15-3z" fill="#86e0c8" />
    </g>
    <g id="q3">
      <ellipse cy="1" rx="13" ry="4" fill="url(#shade)" />
      <path d="M-11 1-7-9 1-12 10-6l2 7C5 4-5 4-11 1z" fill="#a8432f" /><path d="M-11 1-7-9 1-12-1 3z" fill="#f09a68" /><path d="M3-5l5 2-1 3-5-1z" fill="#62cbb5" />
    </g>
    <g id="p4">
      <ellipse cy="1" rx="18" ry="5" fill="url(#shade)" /><circle cy="-18" r="27" fill="url(#ice)" />
      <path d="M-13 1-19-19l5-7 7 6L-4 2z" fill="#4b7fd6" /><path d="M-13 1-19-19l5-7z" fill="#a9dcff" />
      <path d="M5 2 9-16l7-7 4 7L13 1z" fill="#5a6fd8" /><path d="M5 2 9-16l7-7-5 25z" fill="#b9c6ff" />
      <path d="M-7 3-8-31 0-46 8-31 7 3z" fill="#3f86e0" /><path d="M-7 3-8-31 0-46-1 4z" fill="#dff6ff" /><path d="M0-46 8-31-1-27z" fill="#8cc8ff" />
    </g>
    <g id="q4">
      <path d="M-9 1-11-8l4-5 4 5-2 9zM0 2 1-12l5-5 4 6L7 2z" fill="#5688de" /><path d="M-9 1-11-8l4-5-1 14zM0 2 1-12l5-5-3 19z" fill="#d6f1ff" />
    </g>

    <g id="town">
      <ellipse cy="6" rx="19" ry="8" fill="url(#shade)" />
      <path d="M-15 2C-9-3 9-3 15 2L9 15 2 21-7 15z" fill="#6a4a80" /><ellipse cy="2" rx="15" ry="6" fill="#a486b4" />
      <path d="M-9 2-7-20H7L9 2C4 5-4 5-9 2z" fill="url(#stone)" stroke="#35204f" stroke-width="2" />
      <path d="M-8.3-6l.7-7H7.6l.7 7c-5 2-12 2-16.6 0z" fill="var(--c)" />
      <circle class="flame" cy="-27" r="23" fill="url(#glow)" />
      <path d="M-6-20v-11H6v11z" fill="#ffdf7a" stroke="#35204f" stroke-width="2" /><path d="M-11-30 0-43l11 13z" fill="var(--c)" stroke="#35204f" stroke-width="2" stroke-linejoin="round" />
    </g>
    <g id="lighthouse">
      <ellipse cy="8" rx="26" ry="10" fill="url(#shade)" />
      <path d="M-21 3C-12-4 12-4 21 3l-8 15L2 28-10 19z" fill="#6a4a80" /><ellipse cy="3" rx="21" ry="8" fill="#a486b4" />
      <g class="beams"><path d="M0-57 92-76V-38z" fill="url(#beam)" /><path d="M0-57 92-76V-38z" fill="url(#beam)" transform="scale(-1 1)" /></g>
      <path d="M-13 4-8-46H8L13 4C6 8-6 8-13 4z" fill="url(#stone)" stroke="#35204f" stroke-width="2" />
      <path d="M-12-5l1-11h22l1 11c-7 3-17 3-24 0zM-10-27l1-10H9l1 10c-5 2-15 2-20 0z" fill="var(--c)" />
      <circle class="flame" cy="-57" r="34" fill="url(#glow)" />
      <path d="M-12-46h24v-4h-24z" fill="#35204f" /><path d="M-7-50v-13H7v13z" fill="#fff0a8" stroke="#35204f" stroke-width="2" />
      <path d="M-11-62C-9-74 9-74 11-62z" fill="#ffc53d" stroke="#35204f" stroke-width="2" /><path d="M0-71v-12" stroke="#35204f" stroke-width="2" /><path d="M0-84 13-79 0-75z" fill="var(--c)" />
    </g>
  </defs>
)

const Island = ({ hex, terrain, num }: { hex: number; terrain: number; num: number }) => {
  const land = LAND[terrain], dots = pips(num), hot = dots === 5
  const nudge = (i: number) => ((hex * 7 + i * 5) % 9) - 4
  const flip = (i: number) => ((hex + i) % 2 ? -1 : 1)
  return (
    <g>
      <title>{`${RES[terrain]}, ${num}`}</title>
      <path d={CLIFF} fill={`url(#rock${terrain})`} /><path d={CLIFF_SHADE} fill="#2d1747" opacity=".24" />
      <path d="M-70 64c20 14 40 22 70 30 26-7 48-16 70-30" fill="none" stroke="#fff" stroke-opacity=".14" stroke-width="5" />
      <path d={TOP} fill={land.rim} stroke={land.rim} stroke-width="9" stroke-linejoin="round" />
      <path d={TOP} transform="translate(0 2) scale(.965)" fill={`url(#top${terrain})`} stroke={`url(#top${terrain})`} stroke-width="8" stroke-linejoin="round" />
      <path d="M-62-22c24-20 48-24 78-16M-58 30c30 20 60 20 104 2" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="7" stroke-linecap="round" />
      {BACK.map(([x, y], i) => <use href={`#p${terrain}`} transform={`translate(${x + nudge(i)} ${y}) scale(${flip(i) * (0.86 + ((hex + i) % 3) * 0.1)} ${0.86 + ((hex + i) % 3) * 0.1})`} />)}
      {FRONT.map(([x, y], i) => <use href={`#q${terrain}`} transform={`translate(${x + nudge(i) / 2} ${y}) scale(${flip(i)} 1)`} />)}
      <g transform="translate(0 6)">
        <ellipse cy="5" rx="27" ry="25" fill="#2d1747" opacity=".3" />
        <circle r="24" fill="url(#token)" stroke={hot ? '#ffcf5c' : '#e9d5bd'} stroke-width={hot ? 4 : 2.5} />
        <text y="5" text-anchor="middle" class="num" fill={hot ? '#ffd970' : '#fff6e6'}>{num}</text>
        {Array.from({ length: dots }, (_, i) => <circle cx={(i - (dots - 1) / 2) * 5.5} cy="13" r="1.9" fill={hot ? '#ff8a5c' : '#cdb6dd'} />)}
      </g>
    </g>
  )
}

/** Frames the whole map, leaving room for the docks and the cliffs below. */
const frame = (map: MapId): Frame => {
  const xs = MAPS[map].HEXES.map((h) => at(h)[0]), ys = MAPS[map].HEXES.map((h) => at(h)[1])
  const left = Math.min(...xs) - 189, top = Math.min(...ys) - 173
  return { left, top, width: Math.max(...xs) + 187 - left, height: Math.max(...ys) + 232 - top }
}

/** Everything that never changes during a game. */
const Land = ({ map, terrain, nums, docks }: Pick<View, 'map' | 'terrain' | 'nums' | 'docks'>) => {
  const { HEXES, EDGES, VERTS } = MAPS[map]
  const order = HEXES.map((_, i) => i).sort((a, b) => HEXES[a].y - HEXES[b].y)
  return <>
    <Defs />
    <circle r="92" fill="url(#eye)" />
    <g class="swirl" fill="none" stroke="#fff" stroke-linecap="round" stroke-opacity=".75"><path d="M-52 8c4-34 64-44 74-10 8 27-38 36-44 14-3-13 16-18 22-8" stroke-width="7" /><path d="M-30 34c20 16 62 12 72-20" stroke-width="5" /></g>
    {docks.map((d) => {
      const e = EDGES[d.edge], home = HEXES[e.hexes[0]]
      const [x, y] = at({ x: e.x + (e.x - home.x) * 0.72, y: e.y + (e.y - home.y) * 0.72 })
      return (
        <g>
          <title>{d.res < 0 ? 'Skydock: 3 of any one resource for 1' : `Skydock: 2 ${RES[d.res]} for 1`}</title>
          {[e.a, e.b].map((v) => { const [vx, vy] = at(VERTS[v]); return <path d={`M${vx} ${vy}Q${(vx + x) / 2} ${(vy + y) / 2 + 14} ${x} ${y + 20}`} class="rope" /> })}
          <g transform={move([x, y])}>
            <g class="bob" style={{ animationDelay: `${-d.edge % 5}s` }}>
              <path d="M-9 15-5 27H5L9 15" fill="none" stroke="#4a2f52" stroke-width="1.8" /><path d="M-8 26H8L6 36H-6z" fill="#9a5b3c" stroke="#4a2f52" stroke-width="2" />
              <path d="M0-33c19 0 30 13 30 27C30 7 14 14 9 20H-9C-14 14-30 7-30-6c0-14 11-27 30-27z" fill="#fff4e0" stroke="#4a2f52" stroke-width="2.5" />
              <path d="M-9 20C-14 14-30 7-30-6c0-14 9-25 24-27C-20-20-18 4-9 20zM9 20C14 14 30 7 30-6 30-20 21-31 6-33 20-20 18 4 9 20z" fill={d.res < 0 ? '#a48ad0' : LAND[d.res].top[1]} opacity=".85" />
              {d.res < 0 ? <text y="0" text-anchor="middle" class="rate">3:1</text> : <><g transform="translate(-10 -30) scale(.84)"><Mark res={d.res} /></g><text y="10" text-anchor="middle" class="rate small">2:1</text></>}
            </g>
          </g>
        </g>
      )
    })}
    {order.map((h) => <g transform={move(at(HEXES[h]))}><Island hex={h} terrain={terrain[h]} num={nums[h]} /></g>)}
  </>
}

export interface Targets { kind: 'vert' | 'edge' | 'hex'; ids: number[]; label: string; pick: (id: number) => void }

const Spot = ({ label, pick, children }: { label: string; pick: () => void; children: ComponentChildren }) => (
  <g class="spot" role="button" tabIndex={0} aria-label={label} onClick={pick}
    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick() } }}>{children}</g>
)

const ends = (map: MapId, e: number) => {
  const { VERTS, EDGES } = MAPS[map]
  const [ax, ay] = at(VERTS[EDGES[e].a]), [bx, by] = at(VERTS[EDGES[e].b]), k = 0.17
  return [ax + (bx - ax) * k, ay + (by - ay) * k, bx + (ax - bx) * k, by + (ay - by) * k]
}
const span = (map: MapId, e: number) => {
  const [ax, ay, bx, by] = ends(map, e)
  return `M${ax} ${ay}Q${(ax + bx) / 2} ${(ay + by) / 2 - 9} ${bx} ${by}`
}

type Scene = Pick<View, 'map' | 'terrain' | 'nums' | 'docks' | 'verts' | 'edges' | 'storm'> & { roll?: View['roll'] }

const SPARKS = Array.from({ length: 12 }, (_, i) => `rotate(${i * 30 + (i % 2) * 9})`)
const Burst = ({ big }: { big: boolean }) => (
  <g class={`burst ${big ? 'big' : ''}`} aria-hidden="true">
    <circle r="30" />{SPARKS.map((t) => <g transform={t}><path d="M0-22v-13" /></g>)}
  </g>
)

const MOTES = Array.from({ length: 16 }, (_, i) => ({ x: ((i * 311) % 1060) - 490, y: ((i * 197) % 880) - 430, d: i }))

export function Board({ game: g, targets, controls }: { game: Scene; targets?: Targets; controls?: boolean }) {
  const view = useMemo(() => frame(g.map), [g.map])
  const { gestures, step, zoom, max } = useZoom(view)
  const { HEXES, VERTS } = MAPS[g.map]
  // The land is most of the drawing and never changes during a game, so it is only built once.
  const land = useMemo(() => <Land map={g.map} terrain={g.terrain} nums={g.nums} docks={g.docks} />, [JSON.stringify([g.terrain, g.nums, g.docks])])
  const before = useRef(g).current // pieces already there when the page opened don't animate
  const rolled = g.roll ? g.roll.dice[0] + g.roll.dice[1] : 0
  const storm = g.storm < 0 ? [0, 0] : at(HEXES[g.storm])
  return (
    <>
    <svg {...gestures} class="board" viewBox={`${view.left} ${view.top} ${view.width} ${view.height}`} role="group" aria-label="The Lanternreach map">
      {land}
      {g.storm >= 0 && <path d={TOP} transform={move(at(HEXES[g.storm]))} fill="#2a1747" opacity=".42" />}
      {g.roll && g.roll !== before.roll && HEXES.map((h, i) => g.nums[i] === rolled && i !== g.storm && (
        <g key={`r${g.roll!.id}-${i}`} transform={move(at(h))}><path d={TOP} class="yield" /></g>
      ))}
      {g.edges.map((s, e) => s !== null && (
        <g key={`e${e}`} class={before.edges[e] === s ? 'road' : 'road new'} style={{ '--c': COLOURS[s] }}>
          <path d={span(g.map, e)} transform="translate(0 9)" stroke="#2d1747" stroke-opacity=".3" stroke-width="15" />
          <path d={span(g.map, e)} stroke="#35204f" stroke-width="19" /><path d={span(g.map, e)} stroke="#fff1d6" stroke-width="14" />
          <path d={span(g.map, e)} stroke="var(--c)" stroke-width="10" /><path d={span(g.map, e)} stroke="#2d1747" stroke-opacity=".35" stroke-width="10" stroke-dasharray="2 7" stroke-linecap="butt" />
        </g>
      ))}
      {g.verts.map((b, v) => ({ b, v })).sort((m, n) => VERTS[m.v].y - VERTS[n.v].y).map(({ b, v }) => b && (
        <g key={`v${v}-${b.lit}`} transform={move(at(VERTS[v]))} style={{ '--c': COLOURS[b.seat] }}>
          <g class={before.verts[v]?.lit === b.lit ? '' : 'rise'}><use href={b.lit === 2 ? '#lighthouse' : '#town'} /></g>
          {before.verts[v]?.lit !== b.lit && <Burst big={b.lit === 2} />}
        </g>
      ))}
      <g class="storm" style={{ transform: `translate(${storm[0]}px, ${storm[1]}px)` }}>
        <title>The storm</title>
        {g.storm !== before.storm && <path key={g.storm} d={TOP} class="strike" />}
        <g transform={g.storm < 0 ? 'translate(0 10)' : 'translate(0 -34)'}>
          <path class="rain" d="M-38 14l-7 20M-18 18l-7 22M6 18l-7 22M28 16l-7 20" />
          <path class="bolt" d="M4 6-10 28H0L-6 48 16 20H5L12 6z" />
          <path d="M-48 14c-16-2-18-24-2-28 0-16 20-22 30-12 8-16 36-14 40 4 16-6 32 6 28 20 10 8 2 18-10 18z" fill="url(#cloud)" stroke="#281640" stroke-width="2.5" />
          <path d="M-46-10c4-12 16-15 25-8 8-14 30-14 36 0" fill="none" stroke="#b9a7dc" stroke-width="4" stroke-linecap="round" opacity=".7" />
        </g>
      </g>
      <g aria-hidden="true">{MOTES.map((m) => <g transform={`translate(${m.x} ${m.y})`}><circle class="mote" r={5 + (m.d % 4) * 2} fill="url(#glow)" style={{ animationDelay: `${-m.d * 1.3}s`, animationDuration: `${9 + (m.d % 5) * 2}s` }} /></g>)}</g>
      {targets?.ids.map((id) => (
        <Spot key={`${targets.kind}${id}`} label={`${targets.label}, spot ${id + 1}`} pick={() => targets.pick(id)}>
          {targets.kind === 'hex' && <path d={TOP} transform={move(at(HEXES[id]))} class="ring wide" />}
          {targets.kind === 'edge' && <><path d={span(g.map, id)} class="hit" stroke-width="44" /><path d={span(g.map, id)} class="ghost" /></>}
          {targets.kind === 'vert' && <g transform={move(at(VERTS[id]))}><circle r="36" class="hit" /><circle r="17" class="ring" /><circle r="6" fill="#fff" /></g>}
        </Spot>
      ))}
    </svg>
    {controls && <div class="zoom">
      <button class="chip" aria-label="Zoom in" disabled={zoom >= max} onClick={() => step(1.6)}>+</button>
      <button class="chip" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => step(1 / 1.6)}>−</button>
    </div>}
    </>
  )
}

/** Where an island sits on screen, for cards that fly out of it. */
export function islandOnScreen(map: MapId, hex: number) {
  const svg = document.querySelector<SVGSVGElement>('.board')!
  const [x, y] = at(MAPS[map].HEXES[hex])
  return new DOMPoint(x, y).matrixTransform(svg.getScreenCTM()!)
}

const puff = (x: number, y: number, s: number, o: number) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} opacity={o}>
    <path d="M-120 30c-50 0-54-52-10-56 2-44 66-56 86-22 24-40 96-28 98 18 50-10 78 50 30 60z" fill="url(#puff)" />
    <path d="M-126-22c6-36 60-48 80-20 24-36 86-28 96 10" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".6" />
  </g>
)
export const Sky = () => (
  <div class="sky" aria-hidden="true">
    {[[[120, 190, 1, .5], [760, 90, .8, .4], [1330, 260, 1.2, .5], [420, 520, .9, .4]],
      [[80, 640, 1.8, .7], [620, 830, 2.2, .75], [1210, 720, 2, .7], [1560, 480, 1.5, .55]]].map((layer, i) => (
      <svg class={`drift d${i}`} viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
        <defs><linearGradient id="puff" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff3e4" /><stop offset="1" stop-color="#f5a3a8" stop-opacity="0" /></linearGradient></defs>
        {layer.map(([x, y, s, o]) => puff(x, y, s, o))}
      </svg>
    ))}
  </div>
)
