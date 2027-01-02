import { useState } from 'preact/hooks'
import { MAPS } from '../shared/board.ts'
import type { MapId } from '../shared/board.ts'
import { DEFAULTS, GOALS, LOSS, SAFE, SUPPLY, TIMERS } from '../shared/engine.ts'
import type { Settings } from '../shared/engine.ts'
import { fairDice, penalty, share } from './help.tsx'
import { code } from './net.ts'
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

/** The two ways to let someone in: a code to read out, and a link to send. */
export function Invite() {
  const [copied, setCopied] = useState<boolean>()
  const copy = async () => setCopied(await navigator.clipboard.writeText(location.href).then(() => true, () => false))
  return <>
    <p class="code">Game code<b>{code!.replace(/^(.{4})(.{4})$/, '$1-$2')}</b></p>
    <button class="plain" onClick={copy}>{copied ? 'Invite link copied' : 'Copy invite link'}</button>
    {copied === false && <label>Copy this link and send it to your friends<input readOnly value={location.href} onFocus={(e) => e.currentTarget.select()} /></label>}
  </>
}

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

/** Map, bank, target, dice, robber and timer for the next game. Everyone sees them; only the host gets `set`. */
export function GameSettings({ value, players, set }: { value: Settings; players: number; set?: (s: Settings) => void }) {
  const maps = Object.keys(MAPS) as MapId[]
  if (!set) return <>
    <p class="quiet">{MAPS[value.map].name} map, {value.supply} of each resource in the bank. First to {value.goal} victory points. {value.timer ? `${limit(value.timer)} for each turn.` : 'No turn timer.'} {penalty(value)} {value.fair && fairDice}</p>
    <details>
      <summary>See all {maps.length} maps</summary>
      <p class="quiet">Only the host can change the map, so tell them which one you’d like.</p>
      <ul class="maps">{maps.map((id) => <li class={id === value.map ? 'on' : ''}><Mini map={id} /><div><b>{MAPS[id].name}{id === value.map && ', chosen now'}</b><small>Up to {MAPS[id].seats} players, {MAPS[id].HEXES.length} islands. {MAPS[id].note}</small></div></li>)}</ul>
    </details>
  </>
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
      <label>Victory points to win<select value={value.goal} onChange={(e) => set({ ...value, goal: Number(e.currentTarget.value) })}>{GOALS.map((n) => <option value={n}>{n}{n === DEFAULTS.goal && ', as in Catan'}</option>)}</select>{MAPS[value.map].seats > 4 && <small>With six players, 9 takes about as many turns as four players take to reach 10.</small>}</label>
      <label>Dice<select value={String(value.fair)} onChange={(e) => set({ ...value, fair: e.currentTarget.value === 'true' })}><option value="false">Ordinary dice, as in Catan</option><option value="true">Fair dice, with fewer streaks</option></select>{value.fair && <small>{fairDice}</small>}</label>
      <label>When a 7 is rolled, big hands lose<select value={value.loss} onChange={(e) => set({ ...value, loss: Number(e.currentTarget.value) })}>{LOSS.map((n) => <option value={n}>{share(n)}{n === DEFAULTS.loss && ', as in Catan'}</option>)}</select></label>
      {value.loss > 0 && <label>A hand is safe up to<select value={value.safe} onChange={(e) => set({ ...value, safe: Number(e.currentTarget.value) })}>{SAFE.map((n) => <option value={n}>{n} resources{n === DEFAULTS.safe && ', as in Catan'}</option>)}</select>{MAPS[value.map].seats > 4 && <small>Hands grow between turns in a big group. With five or six, try 9 or 11.</small>}</label>}
      <Timer value={value} set={set} />
    </div>
  )
}
