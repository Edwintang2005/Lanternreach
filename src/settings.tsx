import { MAPS } from '../shared/board.ts'
import type { MapId } from '../shared/board.ts'
import { SUPPLY, TIMERS } from '../shared/engine.ts'
import type { Settings } from '../shared/engine.ts'
import { COLOURS } from '../shared/messages.ts'
import type { FromClient, RoomState } from '../shared/messages.ts'

/** The map's outline, small enough to choose by. */
const Mini = ({ map }: { map: MapId }) => {
  const { HEXES, VERTS } = MAPS[map]
  const xs = VERTS.map((v) => v.x), ys = VERTS.map((v) => v.y), left = Math.min(...xs), top = Math.min(...ys)
  return <svg class="mini" viewBox={`${left} ${top} ${Math.max(...xs) - left} ${Math.max(...ys) - top}`} aria-hidden="true">{HEXES.map((h) => <polygon points={h.verts.map((v) => `${VERTS[v].x},${VERTS[v].y}`).join(' ')} />)}</svg>
}

/** Your own piece colour. Nobody can take one that is in use. */
export const ColourPicker = ({ seats, you, send }: { seats: RoomState['seats']; you: number; send: (m: FromClient) => void }) => (
  <fieldset class="swatches">
    <legend>Your colour</legend>
    {COLOURS.map(([name, c], colour) => {
      const owner = seats.find((s) => s.colour === colour)
      return <label style={{ '--c': c }} title={owner && owner !== seats[you] ? `${name}, taken by ${owner.name}` : name}>
        <input type="radio" name="colour" aria-label={name} checked={owner === seats[you]} disabled={owner && owner !== seats[you]} onChange={() => send({ t: 'colour', colour })} />
      </label>
    })}
  </fieldset>
)

/** Ends the game being played, or closes the room for everyone. */
export const HostControls = ({ playing, send }: { playing: boolean; send: (m: FromClient) => void }) => (
  <div class="row">
    {playing && <button class="plain" onClick={() => { if (confirm('End this game for everyone? Nobody wins, and everyone goes back to the lobby.')) send({ t: 'lobby' }) }}>End game</button>}
    <button class="plain" onClick={() => { if (confirm('Close this room for everyone? It is deleted for good and the invite link stops working.')) send({ t: 'close' }) }}>Close room</button>
  </div>
)

const limit = (seconds: number) => (!seconds ? 'No limit' : seconds < 120 ? `${seconds} seconds` : `${seconds / 60} minutes`)

export const Timer = ({ value, set }: { value: Settings; set: (s: Settings) => void }) => (
  <label>Time for each turn<select value={value.timer} onChange={(e) => set({ ...value, timer: Number(e.currentTarget.value) })}>{TIMERS.map((t) => <option value={t}>{limit(t)}</option>)}</select></label>
)

/** Map, bank and timer for the next game. Everyone sees them; only the host gets `set`. */
export function GameSettings({ value, players, set }: { value: Settings; players: number; set?: (s: Settings) => void }) {
  if (!set) return <p class="quiet">{MAPS[value.map].name} map, {value.supply} of each resource in the bank. {value.timer ? `${limit(value.timer)} for each turn.` : 'No turn timer.'}</p>
  const maps = Object.keys(MAPS) as MapId[]
  return (
    <div class="settings">
      {[4, 6].map((seats) => (
        <fieldset disabled={players > seats}>
          <legend>Maps for up to {seats} players</legend>
          {maps.filter((id) => MAPS[id].seats === seats).map((id) => (
            <label class="option"><input type="radio" name="map" checked={value.map === id} onChange={() => set({ ...value, map: id, supply: MAPS[id].supply })} /><Mini map={id} />{MAPS[id].name}</label>
          ))}
        </fieldset>
      ))}
      <p class="quiet">{MAPS[value.map].note} {MAPS[value.map].HEXES.length} islands. The map shown is the one you’ll play.</p>
      <label>Bank: how many of each resource<input type="number" inputMode="numeric" min={SUPPLY.min} max={SUPPLY.max} required aria-describedby="bank-note" value={value.supply}
        onChange={(e) => { if (e.currentTarget.reportValidity()) set({ ...value, supply: e.currentTarget.valueAsNumber }) }} /><small id="bank-note">{MAPS[value.map].supply} suits this map. Fewer makes resources run out.</small></label>
      <Timer value={value} set={set} />
    </div>
  )
}
