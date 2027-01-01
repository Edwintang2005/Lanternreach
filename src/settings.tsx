import { MAPS } from '../shared/board.ts'
import type { MapId } from '../shared/board.ts'
import { SUPPLY } from '../shared/engine.ts'
import type { Settings } from '../shared/engine.ts'

/** The map's outline, small enough to choose by. */
const Mini = ({ map }: { map: MapId }) => {
  const { HEXES, VERTS } = MAPS[map]
  const xs = VERTS.map((v) => v.x), ys = VERTS.map((v) => v.y), left = Math.min(...xs), top = Math.min(...ys)
  return <svg class="mini" viewBox={`${left} ${top} ${Math.max(...xs) - left} ${Math.max(...ys) - top}`} aria-hidden="true">{HEXES.map((h) => <polygon points={h.verts.map((v) => `${VERTS[v].x},${VERTS[v].y}`).join(' ')} />)}</svg>
}

/** Map and bank size for the next game. Everyone sees them; only the host gets `set`. */
export function GameSettings({ value, players, set }: { value: Settings; players: number; set?: (s: Settings) => void }) {
  if (!set) return <p class="quiet">{MAPS[value.map].name} map, {value.supply} of each resource in the bank.</p>
  const maps = Object.keys(MAPS) as MapId[]
  return (
    <div class="settings">
      {[4, 6].map((seats) => (
        <fieldset disabled={players > seats}>
          <legend>Maps for up to {seats} players</legend>
          {maps.filter((id) => MAPS[id].seats === seats).map((id) => (
            <label class="option"><input type="radio" name="map" checked={value.map === id} onChange={() => set({ map: id, supply: MAPS[id].supply })} /><Mini map={id} />{MAPS[id].name}</label>
          ))}
        </fieldset>
      ))}
      <p class="quiet">{MAPS[value.map].note} {MAPS[value.map].HEXES.length} islands, dealt afresh each game.</p>
      <label>Bank: how many of each resource<input type="number" inputMode="numeric" min={SUPPLY.min} max={SUPPLY.max} required value={value.supply}
        onChange={(e) => { if (e.currentTarget.reportValidity()) set({ ...value, supply: e.currentTarget.valueAsNumber }) }} /></label>
    </div>
  )
}
