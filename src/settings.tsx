import { MAPS } from '../shared/board.ts'
import type { MapId } from '../shared/board.ts'
import { SUPPLY } from '../shared/engine.ts'
import type { Settings } from '../shared/engine.ts'

/** Map and bank size for the next game. Everyone sees them; only the host gets `set`. */
export function GameSettings({ value, set }: { value: Settings; set?: (s: Settings) => void }) {
  if (!set) return <p class="quiet">{MAPS[value.map].name} map, {value.supply} of each resource in the bank.</p>
  return (
    <div class="settings">
      <fieldset>
        <legend>Map</legend>
        {(Object.keys(MAPS) as MapId[]).map((id) => (
          <label class="option"><input type="radio" name="map" checked={value.map === id} onChange={() => set({ ...value, map: id })} /><span><b>{MAPS[id].name}</b><small>{MAPS[id].note}</small></span></label>
        ))}
      </fieldset>
      <label>Bank: how many of each resource<input type="number" inputMode="numeric" min={SUPPLY.min} max={SUPPLY.max} required value={value.supply}
        onChange={(e) => { if (e.currentTarget.reportValidity()) set({ ...value, supply: e.currentTarget.valueAsNumber }) }} /></label>
    </div>
  )
}
