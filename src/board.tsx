import type { ComponentChildren } from 'preact'
import { useMemo, useRef } from 'preact/hooks'
import { MAPS } from '../shared/board.ts'
import type { MapId } from '../shared/board.ts'
import { RES, list, pips } from '../shared/engine.ts'
import type { View } from '../shared/engine.ts'
import { Mark } from './icons.tsx'
import { useZoom } from './zoom.ts'
import type { Frame } from './zoom.ts'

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
  { top: ['#ee9468', '#b64b36'], rim: '#ffcdaa', rock: ['#9c4f49', '#562a49'] },
  { top: ['#cdf07c', '#7cc04a'], rim: '#efffc2', rock: ['#8d7a66', '#50425f'] },
  { top: ['#ffe07a', '#eaa52e'], rim: '#fff6c4', rock: ['#b47a52', '#6d4055'] },
  { top: ['#c6cde0', '#7a84a6'], rim: '#f3f5fc', rock: ['#6c7096', '#3c3a66'] },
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
    <radialGradient id="shade"><stop stop-color="#2d1747" stop-opacity=".42" /><stop offset="1" stop-color="#2d1747" stop-opacity="0" /></radialGradient>
    <radialGradient id="eye"><stop stop-color="#fff2dc" /><stop offset=".55" stop-color="#ffc9a8" stop-opacity=".75" /><stop offset="1" stop-color="#ffc9a8" stop-opacity="0" /></radialGradient>
    <linearGradient id="beam"><stop stop-color="#ffe9a0" stop-opacity=".75" /><stop offset="1" stop-color="#ffe9a0" stop-opacity="0" /></linearGradient>
    <linearGradient id="stone"><stop stop-color="#fff8ea" /><stop offset="1" stop-color="#d3bfcf" /></linearGradient>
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
      <ellipse cy="1" rx="22" ry="6" fill="url(#shade)" />
      <path d="M-21 1C-19-14-13-29-2-31 11-32 18-15 21 1 10 5-10 5-21 1z" fill="#9c3a2e" /><path d="M-21 1C-19-14-13-29-2-31 2-31 5-30 8-27-3-22-8-10-8 4-13 3-17 2-21 1z" fill="#e0734c" />
      <path d="M-12-20C-9-26-6-29-2-29 1-29 3-28 5-27-2-25-7-22-12-20z" fill="#ffb58c" /><path d="M-4-9c7 2 14 1 20-2M-7-1c8 2 17 2 25-1" fill="none" stroke="#6f2530" stroke-width="2" stroke-linecap="round" opacity=".6" />
    </g>
    <g id="q1">
      <ellipse cy="2" rx="17" ry="4" fill="url(#shade)" />
      <path d="M-15-6H-1V2H-15zM1-6H15V2H1zM-8-15H7v8H-8z" fill="#b5432e" stroke="#6f2530" stroke-width="1.6" stroke-linejoin="round" /><path d="M-14-5H-2v2.5H-14zM2-5H14v2.5H2zM-7-14H6v2.5H-7z" fill="#ffa67f" />
    </g>
    <g id="p2">
      <ellipse cy="1" rx="19" ry="5" fill="url(#shade)" />
      <path d="M-8-5V1M-2-4V1M5-4V1M10-5V1" stroke="#45315c" stroke-width="3" stroke-linecap="round" />
      <path d="M-12-6c-5-2-5-9 0-11 0-6 7-8 10-5 4-4 11-2 12 2 6 0 8 8 3 11 0 5-6 7-9 4-4 3-9 2-10 0-3 2-6 1-6-1z" fill="#fff" stroke="#8b7aa3" stroke-width="1.6" />
      <path d="M-11-8c5 3 19 3 24-1-1 5-6 6-9 4-4 3-9 2-10 0-2 1-5 0-5-3z" fill="#d9cfe6" />
      <path d="M-20-17c0-4 9-5 10 0 1 5-2 10-5 10s-5-5-5-10z" fill="#45315c" /><path d="M-20-17c-3-1-5 0-5 2 2 1 4 1 5 0zM-10-17c3-1 5 0 5 2-2 1-4 1-5 0z" fill="#6b5488" /><path d="M-20-18c0-5 9-6 10 0-3 1-7 1-10 0z" fill="#fff" />
      <circle cx="-17" cy="-14" r="1.2" fill="#fff" /><circle cx="-13" cy="-14" r="1.2" fill="#fff" />
    </g>
    <g id="q2">
      <path d="M-9 2c0-5-2-8-4-10M-6 2c0-6 0-9 1-12M-3 2c0-4 2-7 4-9M6 2c0-4-1-6-3-8M9 2c0-4 1-7 3-9" fill="none" stroke="#4b8f34" stroke-width="2.6" stroke-linecap="round" />
      <circle cx="-5" cy="-11" r="3.4" fill="#fff" /><circle cx="-5" cy="-11" r="1.4" fill="#ffb02e" /><circle cx="12" cy="-8" r="3" fill="#fff" /><circle cx="12" cy="-8" r="1.3" fill="#ffb02e" />
    </g>
    <g id="p3">
      <ellipse cy="1" rx="17" ry="5" fill="url(#shade)" />
      <path d="M-5 1C-6-8-11-16-15-22M-2 1C-2-10-6-20-7-28M1 1V-31M4 1C4-10 7-20 9-28M6 1C7-8 12-16 16-21" fill="none" stroke="#b8741a" stroke-width="2.6" stroke-linecap="round" />
      <path d="M-13-17c-6-2-8-8-6-13 5 2 8 7 6 13zM-6-22c-5-4-6-11-2-16 5 3 6 10 2 16zM1-25c-5-5-5-12 0-17 5 5 5 12 0 17zM8-22c-4-6-3-13 2-16 4 5 3 12-2 16zM14-16c-2-6 1-11 6-13 2 5 0 11-6 13z" fill="#ffc53a" stroke="#a65d10" stroke-width="1.6" stroke-linejoin="round" />
      <path d="M-14-19c-3-2-4-5-4-8 2 2 4 5 4 8zM-7-24c-2-3-3-7-1-11 2 3 2 7 1 11zM0-27c-2-4-2-8 1-12 1 4 1 8-1 12zM8-24c-1-4 0-8 2-11 1 4 0 8-2 11zM15-18c0-3 1-6 4-8 0 3-1 6-4 8z" fill="#fff0a8" />
      <path d="M-7-7C-3-5 4-5 9-7L8-2C4 0-3 0-6-2z" fill="#c8452f" />
    </g>
    <g id="q3">
      <path d="M-16 2C-6 5 8 5 17 2" fill="none" stroke="#b8741a" stroke-width="3" stroke-linecap="round" /><path d="M-11 2V-6M-4 3V-8M4 3V-8M11 2V-6" stroke="#b8741a" stroke-width="2" />
      <path d="M-11-4c-3-3-3-7 0-10 3 3 3 7 0 10zM-4-6c-3-3-3-7 0-10 3 3 3 7 0 10zM4-6c-3-3-3-7 0-10 3 3 3 7 0 10zM11-4c-3-3-3-7 0-10 3 3 3 7 0 10z" fill="#fff0a8" stroke="#c98a1e" stroke-width="1.2" />
    </g>
    <g id="p4">
      <ellipse cy="1" rx="23" ry="6" fill="url(#shade)" />
      <path d="M-22 1-12-21-5-14 3-39 13-22 23 1C10 5-10 5-22 1z" fill="#4b5378" /><path d="M-22 1-12-21-5-14 3-39 0 4C-8 4-16 3-22 1z" fill="#8d97b8" />
      <path d="M-5-14 3-39 13-22 8-25 5-20 1-25-2-17z" fill="#fff" /><path d="M3-39 13-22 8-25 5-20 2-24z" fill="#cfd8ee" /><path d="M-12-21-16-12-12-14-9-11-7-16z" fill="#fff" />
    </g>
    <g id="q4">
      <ellipse cy="2" rx="15" ry="4" fill="url(#shade)" />
      <path d="M-13 2-12-7-4-13 5-10 13-4 14 2C6 5-6 5-13 2z" fill="#525b80" /><path d="M-13 2-12-7-4-13 0-5-3 3C-7 3-10 3-13 2z" fill="#a3adcb" /><path d="M3-5 8-6 9-2 5 0zM-8-5-5-7-4-3-7-2z" fill="#ffcf5c" />
    </g>

    <g id="town">
      <ellipse cy="6" rx="24" ry="9" fill="url(#shade)" />
      <path d="M-20 3C-12-4 12-4 20 3L12 15 2 22-9 15z" fill="#6a4a80" /><ellipse cy="3" rx="20" ry="7" fill="#a486b4" />
      <path d="M-15-17H15V3C8 7-8 7-15 3z" fill="url(#stone)" stroke="#35204f" stroke-width="2.5" stroke-linejoin="round" />
      <circle class="flame" cy="-8" r="17" fill="url(#glow)" /><path d="M-5-12H5V-2H-5z" fill="#ffdf7a" stroke="#35204f" stroke-width="2" /><path d="M0-12V-2M-5-7H5" stroke="#35204f" stroke-width="1.5" />
      <path d="M9-36h6v12H9z" fill="#d3bfcf" stroke="#35204f" stroke-width="2" /><path d="M-22-15 0-39 22-15z" fill="var(--c)" stroke="#35204f" stroke-width="2.5" stroke-linejoin="round" /><path d="M-14-19 0-34" stroke="#fff" stroke-opacity=".5" stroke-width="3" stroke-linecap="round" />
    </g>
    <g id="robber">
      <ellipse cy="2" rx="30" ry="8" fill="#2d1747" opacity=".45"/>
      <path d="M17-34C34-44 50-28 46-10 43 3 22 4 16-6z" fill="#c98b4a" stroke="#281640" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M21-30c10-6 20 0 21 11" fill="none" stroke="#f0c07e" stroke-width="3" stroke-linecap="round"/>
      <path d="M33-20l3 6 6 1-5 4 1 6-5-3-6 3 2-6-5-4 6-1z" fill="#ffdf7a"/>
      <path d="M-25 2C-27-24-19-44 0-46 19-44 27-24 25 2 12 7-12 7-25 2z" fill="#4b3270" stroke="#281640" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M-25 2C-27-24-19-44-4-46-14-34-15-12-12 5-17 5-22 4-25 2z" fill="#6a4a96"/>
      <path d="M-20-40C-24-66-8-80 4-84 2-79 6-76 10-72 20-64 22-52 20-40 8-32-8-32-20-40z" fill="#5b3f86" stroke="#281640" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M-17-44C-19-62-9-72-1-77-8-66-10-54-9-37-13-39-15-41-17-44z" fill="#8565b4"/>
      <path d="M-12-44c-2-14 4-20 12-20s14 6 12 20c-7 6-17 6-24 0z" fill="#f2b98c"/>
      <path d="M-13-56c8-3 18-3 26 0v9c-5 3-9 2-13-1-4 3-8 4-13 1z" fill="#281640"/>
      <circle cx="-6" cy="-51.5" r="3" fill="#fff6e6"/><circle cx="6" cy="-51.5" r="3" fill="#fff6e6"/><circle cx="-5" cy="-51.5" r="1.4" fill="#281640"/><circle cx="7" cy="-51.5" r="1.4" fill="#281640"/>
      <path d="M-4-42c3 2 6 1 8-1" fill="none" stroke="#8a4a3a" stroke-width="2" stroke-linecap="round"/>
      <path d="M-18-36C-8-29 8-29 18-36l3 7C9-21-9-21-21-29z" fill="#e0503c" stroke="#281640" stroke-width="2"/>
      <path d="M4-20c6-6 12-9 18-11" fill="none" stroke="#281640" stroke-width="9" stroke-linecap="round"/><path d="M4-20c6-6 12-9 18-11" fill="none" stroke="#6a4a96" stroke-width="5" stroke-linecap="round"/><circle cx="21" cy="-31" r="5" fill="#f2b98c" stroke="#281640" stroke-width="2"/>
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

export interface Targets { kind: 'vert' | 'edge' | 'hex'; ids: number[]; label: string; pick: (id: number) => void; chosen?: number }

const Spot = ({ label, chosen, pick, children }: { label: string; chosen: boolean; pick: () => void; children: ComponentChildren }) => (
  <g class={`spot ${chosen ? 'chosen' : ''}`} role="button" tabindex={0} aria-label={label} // SVG ignores tabIndex
    onClick={pick}
    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick() } }}>{children}</g>
)

const ends = (map: MapId, e: number) => {
  const { VERTS, EDGES } = MAPS[map]
  const [ax, ay] = at(VERTS[EDGES[e].a]), [bx, by] = at(VERTS[EDGES[e].b]), k = 0.12
  return [ax + (bx - ax) * k, ay + (by - ay) * k, bx + (ax - bx) * k, by + (ay - by) * k]
}
const span = (map: MapId, e: number) => {
  const [ax, ay, bx, by] = ends(map, e)
  return `M${ax} ${ay}Q${(ax + bx) / 2} ${(ay + by) / 2 - 9} ${bx} ${by}`
}

type Scene = Pick<View, 'map' | 'terrain' | 'nums' | 'docks' | 'verts' | 'edges' | 'robber'> & { roll?: View['roll'] }

/** Describes a spot by the islands it touches, for people who can't see the map. */
const place = (g: Scene, kind: Targets['kind'], id: number) => {
  const { VERTS, EDGES } = MAPS[g.map]
  const hexes = kind === 'hex' ? [id] : kind === 'edge' ? EDGES[id].hexes : VERTS[id].hexes
  return id < 0 ? 'the Eye' : list(hexes.map((h) => `${RES[g.terrain[h]]} ${g.nums[h]}`))
}

const SPARKS = Array.from({ length: 12 }, (_, i) => `rotate(${i * 30 + (i % 2) * 9})`)
const Burst = ({ big }: { big: boolean }) => (
  <g class={`burst ${big ? 'big' : ''}`} aria-hidden="true">
    <circle r="30" />{SPARKS.map((t) => <g transform={t}><path d="M0-22v-13" /></g>)}
  </g>
)

const MOTES = Array.from({ length: 16 }, (_, i) => ({ x: ((i * 311) % 1060) - 490, y: ((i * 197) % 880) - 430, d: i }))

/** `colours` holds each seat's piece colour. */
export function Board({ game: g, names, colours, targets, controls }: { game: Scene; names?: string[]; colours: string[]; targets?: Targets; controls?: boolean }) {
  const view = useMemo(() => frame(g.map), [g.map])
  const { gestures, step, zoom, max, recentre } = useZoom(view)
  const { HEXES, VERTS } = MAPS[g.map]
  // The land is most of the drawing and never changes during a game, so it is only built once.
  const land = useMemo(() => <Land map={g.map} terrain={g.terrain} nums={g.nums} docks={g.docks} />, [JSON.stringify([g.terrain, g.nums, g.docks])])
  const before = useRef(g).current // pieces already there when the page opened don't animate
  const rolled = g.roll ? g.roll.dice[0] + g.roll.dice[1] : 0
  const home = (hex: number) => (hex < 0 ? [0, 0] as [number, number] : at(HEXES[hex])) // the robber starts in the Eye
  const robber = home(g.robber)
  const spots = targets?.ids.map((id) => (
    <Spot key={`${targets.kind}${id}`} chosen={targets.chosen === id} label={`${targets.label}: ${place(g, targets.kind, id)}`} pick={() => targets.pick(id)}>
      {targets.kind === 'hex' && <path d={TOP} transform={move(home(id))} class="ring wide" />}
      {targets.kind === 'edge' && <><path d={span(g.map, id)} class="hit" stroke-width="44" /><path d={span(g.map, id)} class="ghost edge" /><path d={span(g.map, id)} class="ghost" /></>}
      {targets.kind === 'vert' && <g transform={move(at(VERTS[id]))}><circle r="36" class="hit" /><circle r="20" class="ring edge" /><circle r="17" class="ring" /></g>}
    </Spot>
  ))
  return (
    <>
    <svg {...gestures} class="board" viewBox={`${view.left} ${view.top} ${view.width} ${view.height}`} role="group" aria-label="The Lanternreach map">
      {land}
      {g.robber >= 0 && <path d={TOP} transform={move(at(HEXES[g.robber]))} fill="#2a1747" opacity=".42" />}
      {targets?.kind !== 'vert' && spots /* under the pieces, so you can see who is there */}
      {g.roll && g.roll !== before.roll && HEXES.map((h, i) => g.nums[i] === rolled && i !== g.robber && (
        <g key={`r${g.roll!.id}-${i}`} transform={move(at(h))}><path d={TOP} class="yield" /></g>
      ))}
      {g.edges.map((s, e) => s !== null && (
        <g key={`e${e}`} class={before.edges[e] === s ? 'road' : 'road new'} style={{ '--c': colours[s] }}>
          {names && <title>{names[s]}’s road</title>}
          <path d={span(g.map, e)} transform="translate(0 9)" stroke="#2d1747" stroke-opacity=".35" stroke-width="26" />
          <path d={span(g.map, e)} stroke="#281640" stroke-width="31" /><path d={span(g.map, e)} stroke="#fff8ea" stroke-width="25" />
          <path d={span(g.map, e)} stroke="var(--c)" stroke-width="17" /><path d={span(g.map, e)} stroke="#fff" stroke-opacity=".4" stroke-width="3" />
        </g>
      ))}
      {g.verts.map((b, v) => ({ b, v })).sort((m, n) => VERTS[m.v].y - VERTS[n.v].y).map(({ b, v }) => b && (
        <g key={`v${v}-${b.lit}`} class="piece" transform={move(at(VERTS[v]))} style={{ '--c': colours[b.seat] }}>
          {names && <title>{names[b.seat]}’s {b.lit === 2 ? 'lighthouse' : 'town'}: {place(g, 'vert', v)}</title>}
          <g class={before.verts[v]?.lit === b.lit ? '' : 'rise'}><use href={b.lit === 2 ? '#lighthouse' : '#town'} transform={b.lit === 2 ? 'scale(.92 .78)' : undefined} /></g>
          {before.verts[v]?.lit !== b.lit && <Burst big={b.lit === 2} />}
        </g>
      ))}
      <g class="robber" style={{ transform: `translate(${robber[0]}px, ${robber[1]}px)` }}>
        <title>{g.robber < 0 ? 'The robber, waiting in the Eye' : `The robber, blocking ${place(g, 'hex', g.robber)}`}</title>
        <use href="#robber" transform={g.robber < 0 ? 'translate(0 34)' : 'translate(0 -20) scale(.82)'} />
      </g>
      <g aria-hidden="true">{MOTES.map((m) => <g transform={`translate(${m.x} ${m.y})`}><circle class="mote" r={5 + (m.d % 4) * 2} fill="url(#glow)" style={{ animationDelay: `${-m.d * 1.3}s`, animationDuration: `${9 + (m.d % 5) * 2}s` }} /></g>)}</g>
      {targets?.kind === 'vert' && spots}
    </svg>
    {controls && <div class="zoom">
      {recentre && <button class="chip" aria-label="Recentre the map" title="Recentre the map" onClick={recentre}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6" /><path d="M12 2v5M12 17v5M2 12h5M17 12h5" /></svg></button>}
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
