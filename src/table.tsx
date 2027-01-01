import type { ComponentChildren } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { MapId } from '../shared/board.ts'
import {
  COST, GOAL, HAND_LIMIT, RES, bankRate, townSpots, roadSpots, has, lighthouseSpots, list, piecesLeft, stormVictims, sum, toll, waitingOn,
} from '../shared/engine.ts'
import type { Action, Deal, Hand, Omen, Roll, View } from '../shared/engine.ts'
import { COLOURS } from '../shared/messages.ts'
import type { FromClient, RoomState } from '../shared/messages.ts'
import { Board, islandOnScreen } from './board.tsx'
import type { Targets } from './board.tsx'
import { Icon } from './icons.tsx'
import { ColourPicker, HostControls } from './settings.tsx'
import { useMute, useSounds } from './sound.ts'
import { Victory } from './victory.tsx'

type Piece = 'road' | 'town' | 'lighthouse'
type Panel = 'trade' | Extra | Omen | null
type Extra = 'help' | 'log' | 'settings' // these stay open when the turn changes
const PIECES: Piece[] = ['road', 'town', 'lighthouse']
const OMENS: Record<Omen, [string, string]> = {
  stormcaller: ['Stormcaller', 'Move the storm and take a card from someone beside it.'],
  tailwind: ['Tailwind', 'Build two roads for free.'],
  windfall: ['Windfall', 'Take any two resources.'],
  festival: ['Lantern Festival', 'Name a resource. Everyone else gives you all of theirs.'],
  keepsake: ['Keepsake', 'Worth 1 light. Hidden until the end.'],
}
const empty = (): Hand => [0, 0, 0, 0, 0]
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

const Cards = ({ hand }: { hand: Hand }) => (
  <span class="cards">{hand.flatMap((n, r) => (n ? [<span>{n}<Icon res={r} /></span>] : []))}</span>
)

/** What the bank has left, zeros included. */
const Left = ({ bank }: { bank: Hand }) => <span class="cards">{bank.map((n, r) => <span class={n ? '' : 'out'}>{n}<Icon res={r} /></span>)}</span>

const PIPS = [[4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]]
const Dice = ({ roll }: { roll: Roll }) => (
  <div class="dice" role="img" aria-label={`Rolled ${roll.dice[0] + roll.dice[1]}`}>
    {roll.dice.map((n, d) => (
      <svg key={`${roll.id}-${d}`} viewBox="0 0 60 60" class={`die d${d}`}>
        <rect x="3" y="6" width="54" height="52" rx="13" fill={d ? '#c98a4b' : '#3b2358'} /><rect x="3" y="2" width="54" height="52" rx="13" fill={d ? '#fff1d6' : '#6b47a0'} />
        {PIPS[n - 1].map((p) => <circle cx={16 + (p % 3) * 14} cy={14 + Math.floor(p / 3) * 14} r="4.8" fill={d ? '#4a2a5e' : '#ffd970'} />)}
      </svg>
    ))}
  </div>
)

/** Sends each gained card from its island to the player who earned it. */
function useFlights(map: MapId, roll: Roll | null) {
  const seen = useRef(roll?.id)
  useEffect(() => {
    if (!roll || roll.id === seen.current) return
    seen.current = roll.id
    if (still()) return
    roll.gains.forEach((gain, i) => {
      const from = islandOnScreen(map, gain.hex), to = document.getElementById(`seat${gain.seat}`)?.getBoundingClientRect()
      const art = document.getElementById(`card${gain.res}`)?.querySelector('.icon')
      if (!to || !art) return
      const chip = document.createElement('div')
      chip.className = `flight r${gain.res}`
      chip.append(art.cloneNode(true))
      document.body.append(chip)
      const end = `translate(${to.left + to.width / 2}px, ${to.top + to.height / 2}px)`
      chip.animate([
        { transform: `translate(${from.x}px, ${from.y}px) scale(0)`, opacity: 0 },
        { transform: `translate(${from.x}px, ${from.y - 50}px) scale(1.2)`, opacity: 1, offset: 0.35 },
        { transform: `${end} scale(.5)`, opacity: 0.6 },
      ], { duration: 1100, delay: 650 + i * 90, easing: 'ease-in-out', fill: 'backwards' }).onfinish = () => chip.remove()
    })
  }, [roll?.id])
}

const Sheet = ({ title, close, children }: { title: string; close?: () => void; children: ComponentChildren }) => (
  <section class="paper sheet" role="dialog" aria-label={title}>
    <header><h2>{title}</h2>{close && <button class="link" onClick={close}>Close</button>}</header>
    {children}
  </section>
)

const Steppers = ({ value, max, set }: { value: Hand; max: (r: number) => number; set: (h: Hand) => void }) => {
  const change = (r: number, d: number) => set(value.map((n, i) => (i === r ? n + d : n)))
  return (
    <div class="steppers">
      {value.map((n, r) => (
        <div class={n ? 'on' : ''}>
          <button aria-label={`More ${RES[r]}`} disabled={n >= max(r)} onClick={() => change(r, 1)}><Icon res={r} label={false} /><b>{n}</b></button>
          <button class="less" aria-label={`Less ${RES[r]}`} disabled={!n} onClick={() => change(r, -1)}>−</button>
        </div>
      ))}
    </div>
  )
}

function Trade({ g, me, act, close }: { g: View; me: number; act: (a: Action) => void; close: () => void }) {
  const [give, setGive] = useState(empty), [get, setGet] = useState(empty)
  const hand = g.players[me].hand!
  const kinds = give.flatMap((n, r) => (n ? [r] : []))
  const bank = kinds.length === 1 && sum(get) === 1 && g.bank[get.indexOf(1)] > 0 && give[kinds[0]] === bankRate(g, me, kinds[0])
  const ready = sum(give) > 0 && sum(get) > 0
  return (
    <Sheet title="Trade" close={close}>
      <h3>You give</h3><Steppers value={give} max={(r) => (get[r] ? 0 : hand[r])} set={setGive} />
      <h3>You get</h3><Steppers value={get} max={(r) => (give[r] ? 0 : 9)} set={setGet} />
      <div class="row">
        <button class="go" disabled={!ready} onClick={() => { act({ t: 'offer', give, get }); close() }}>Offer to players</button>
        <button class="plain" disabled={!bank} onClick={() => { act({ t: 'bank', give: kinds[0], get: get.indexOf(1) }); setGive(empty()); setGet(empty()) }}>Trade with the bank</button>
      </div>
      <p class="quiet">Left in the bank: <Left bank={g.bank} /></p>
      <p class="quiet">Bank rates for 1 resource: {RES.map((_, r) => <span class="rates">{bankRate(g, me, r)}<Icon res={r} /></span>)}</p>
    </Sheet>
  )
}

const Terms = ({ give, get }: Deal) => <p class="swap"><span>You give</span><Cards hand={give} /><span>You get</span><Cards hand={get} /></p>

function Counter({ start, hand, act, close }: { start: Deal; hand: Hand; act: (a: Action) => void; close: () => void }) {
  const [give, setGive] = useState(start.give.map((n, r) => Math.min(n, hand[r]))), [get, setGet] = useState(start.get)
  return (
    <Sheet title="Counter-offer" close={close}>
      <h3>You give</h3><Steppers value={give} max={(r) => (get[r] ? 0 : hand[r])} set={setGive} />
      <h3>You get</h3><Steppers value={get} max={(r) => (give[r] ? 0 : 9)} set={setGet} />
      <button class="go" disabled={!sum(give) || !sum(get)} onClick={() => { act({ t: 'counter', give, get }); close() }}>Send counter-offer</button>
    </Sheet>
  )
}

function Offer({ g, me, act }: { g: View; me: number; act: (a: Action) => void }) {
  const [countering, setCountering] = useState(false)
  const o = g.offer!, hand = g.players[me].hand!, them = g.players[g.turn].name
  if (g.turn === me) {
    const quiet = g.players.filter((_, s) => s !== me && o.replies[s] === undefined && !o.counters[s])
    const live = Object.values(o.replies).includes(true) || Object.keys(o.counters).length > 0
    return (
      <Sheet title="Your offer">
        <Terms {...o} />
        {g.players.map((p, s) => o.counters[s]
          ? <div class="counter"><b>{p.name} suggests</b><Terms {...o.counters[s]} /><button class="go" disabled={!has(hand, o.counters[s].give)} onClick={() => act({ t: 'accept', seat: s })}>Take {p.name}’s deal</button></div>
          : o.replies[s] && <button class="go" onClick={() => act({ t: 'accept', seat: s })}>Trade with {p.name}</button>)}
        <p class="quiet">{quiet.length ? `Waiting for ${quiet.map((p) => p.name).join(', ')}` : live ? '' : 'Nobody wants this trade.'}</p>
        <button class="plain" onClick={() => act({ t: 'withdraw' })}>Withdraw offer</button>
      </Sheet>
    )
  }
  const mine: Deal = { give: o.get, get: o.give }, sent = o.counters[me], reply = o.replies[me]
  if (countering) return <Counter start={sent ? { give: sent.get, get: sent.give } : mine} hand={hand} act={act} close={() => setCountering(false)} />
  return (
    <Sheet title={`${them} offers a trade`}>
      <Terms {...(sent ? { give: sent.get, get: sent.give } : mine)} />
      {sent ? <p class="quiet">You sent this counter-offer. {them} decides.</p>
        : reply !== undefined && <p class="quiet">{reply ? `You accepted. ${them} decides who to trade with.` : 'You declined.'}</p>}
      <div class="row">
        {!sent && reply === undefined && <button class="go" disabled={!has(hand, o.get)} onClick={() => act({ t: 'reply', yes: true })}>Accept</button>}
        <button class="plain" disabled={!sum(hand)} onClick={() => setCountering(true)}>{sent ? 'Change it' : 'Counter-offer'}</button>
        {reply !== false && <button class="plain" onClick={() => act({ t: 'reply', yes: false })}>{sent || reply ? 'Back out' : 'Decline'}</button>}
      </div>
    </Sheet>
  )
}

function Choose({ title, note, count, bank, done, close }: { title: string; note: string; count: number; bank?: Hand; done: (picked: number[]) => void; close: () => void }) {
  const [picked, setPicked] = useState<number[]>([])
  const pick = (r: number) => (picked.length + 1 === count ? done([...picked, r]) : setPicked([...picked, r]))
  return (
    <Sheet title={title} close={close}>
      <p>{note}{picked.length > 0 && ` First: ${RES[picked[0]]}. Choose one more.`}</p>
      <div class="picks">{RES.map((name, r) => <button class={`card r${r}`} disabled={bank && bank[r] <= picked.filter((p) => p === r).length} onClick={() => pick(r)}><Icon res={r} label={false} /><span>{name}</span></button>)}</div>
    </Sheet>
  )
}

function Toll({ hand, act }: { hand: Hand; act: (a: Action) => void }) {
  const [cards, setCards] = useState(empty)
  const n = sum(cards), owed = toll(sum(hand))
  return (
    <Sheet title="The storm takes its toll">
      <p>You hold more than {HAND_LIMIT} resources, so you lose half. Choose {owed}.</p>
      <Steppers value={cards} max={(r) => (n < owed ? hand[r] : cards[r])} set={setCards} />
      <button class="go" disabled={n !== owed} onClick={() => act({ t: 'toll', cards })}>{n === owed ? 'Give up these resources' : `${n} of ${owed} chosen`}</button>
    </Sheet>
  )
}

/** Counts down to `ends`. It isn't announced, because it changes every second. */
function Clock({ ends }: { ends: number }) {
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 250); return () => clearInterval(t) }, [])
  const left = Math.max(0, Math.ceil((ends - Date.now()) / 1000))
  return <span class={`clock ${left <= 10 ? 'low' : ''}`} role="timer" aria-live="off">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>
}

const Log = ({ g, colours, count }: { g: View; colours: string[]; count?: number }) => (
  <ol class="log">{g.log.slice(count ? -count : 0).reverse().map((l) => <li><b style={{ '--c': colours[l.seat] }}>{g.players[l.seat].name}</b> {l.text}</li>)}</ol>
)

const Help = ({ close }: { close: () => void }) => (
  <Sheet title="How to play" close={close}>
    <p>Be first to <b>{GOAL} light</b>. A town is worth 1 and a lighthouse 2.</p>
    <ul class="help">
      <li><b>Each turn,</b> roll the dice. Islands showing that number give a card to every town on their corners, and two to every lighthouse.</li>
      <li><b>Then</b> trade and build as much as you like. Towns need at least two edges between them.</li>
      <li><b>The bank</b> holds a set number of each resource. If a roll owes more than it has left, nobody gets that resource, unless only one player is owed.</li>
      <li><b>On a 7,</b> anyone holding more than {HAND_LIMIT} resources loses half, rounded down. The roller moves the storm, which shuts down an island and takes a card from a neighbour.</li>
      <li><b>Long Span:</b> 2 light for the longest unbroken line of at least 5 roads.</li>
      <li><b>Stormbreaker:</b> 2 light for playing the most Stormcallers, at least 3.</li>
      <li><b>Skydocks:</b> a town beside a balloon gets its better bank rate.</li>
      <li><b>Cards:</b> play one a turn, but not on the turn you buy it.</li>
      <li><b>Out of time:</b> if the turn timer runs out, or you lose connection for two minutes on your turn, the game rolls for you and ends your turn. Nobody can play your turn for you.</li>
    </ul>
    <h3>Costs</h3>
    <ul class="costs">{Object.entries(COST).map(([k, c]) => <li>{k}<Cards hand={c} /></li>)}</ul>
  </Sheet>
)

function prompt(g: View, me: number, mode: Piece | null, seats: RoomState['seats']) {
  const mine = waitingOn(g).includes(me)
  if (!mine) {
    const away = waitingOn(g).filter((s) => !seats[s].online)
    if (away.length) return `Waiting for ${list(away.map((s) => g.players[s].name))} to reconnect`
    const names = list(waitingOn(g).map((s) => g.players[s].name))
    return g.phase === 'setup' ? `${names} is settling in` : g.phase === 'toll' ? `Waiting for ${names} to pay the storm` : `${names}’s turn`
  }
  if (g.phase === 'setup') return g.setupVert === null ? `Place your ${g.setup < g.players.length ? 'first' : 'second'} town` : 'Add a road beside it'
  if (g.phase === 'storm') return 'Move the storm to an island'
  if (g.phase === 'roll') return 'Your turn. Roll the dice'
  if (g.phase === 'toll') return 'The storm takes its toll'
  if (g.freeRoads) return `Place ${g.freeRoads} free ${g.freeRoads > 1 ? 'roads' : 'road'}`
  return mode ? `Choose where to build your ${mode}` : 'Trade, build or end your turn'
}

export function Table({ state, game: g, send }: { state: RoomState; game: View; send: (m: FromClient) => void }) {
  const me = state.you, my = g.players[me], hand = my.hand!
  const mine = g.turn === me
  const main = mine && g.phase === 'main'
  const [mode, setMode] = useState<Piece | null>(null)
  const [panel, setPanel] = useState<Panel>(null)
  const [stormHex, setStormHex] = useState<number | null>(null)
  const act = (action: Action) => send({ t: 'act', action })
  const colours = state.seats.map((s) => COLOURS[s.colour][1])
  const ends = useMemo(() => state.left === null ? null : Date.now() + state.left, [state])
  const [muted, toggleMute] = useMute()
  useFlights(g.map, g.roll)
  useSounds(g, me)
  useEffect(() => { setMode(null); setStormHex(null); if (!main) setPanel((p) => (p === 'help' || p === 'log' || p === 'settings' ? p : null)) }, [g.phase, g.turn])
  const asked = waitingOn(g).includes(me)
  useEffect(() => {
    document.title = asked ? 'Your move · Lanternreach' : 'Lanternreach'
    return () => { document.title = 'Lanternreach' }
  }, [asked])

  const spots = { road: roadSpots(g, me, g.setupVert), town: townSpots(g, me, g.phase === 'setup'), lighthouse: lighthouseSpots(g, me) }
  const left = piecesLeft(g, me)
  const canBuild = (p: Piece) => main && left[p] > 0 && spots[p].length > 0 && has(hand, COST[p])
  const victims = (hex: number) => stormVictims(g, hex, me, (s) => g.players[s].cards)

  let targets: Targets | undefined
  const building: Piece | null = !mine ? null : g.phase === 'setup' ? (g.setupVert === null ? 'town' : 'road')
    : main ? (g.freeRoads ? 'road' : mode && canBuild(mode) ? mode : null) : null
  if (building) targets = {
    kind: building === 'road' ? 'edge' : 'vert', ids: spots[building], label: `Build a ${building}`,
    pick: (at) => { act({ t: building, at }); setMode(null) },
  }
  else if (mine && g.phase === 'storm' && stormHex === null) targets = {
    kind: 'hex', ids: g.terrain.flatMap((_, i) => (i === g.storm ? [] : [i])), label: 'Send the storm here',
    pick: (hex) => { const v = victims(hex); if (v.length > 1) setStormHex(hex); else act({ t: 'storm', hex, from: v[0] }) },
  }

  const playable = (o: View['players'][0]['omens']) => (o ?? []).map((c) => ({
    ...c, ok: mine && !g.played && c.type !== 'keepsake' && c.turn < g.turnNo && (g.phase === 'main' || (g.phase === 'roll' && c.type === 'stormcaller')),
  }))
  const over = g.phase === 'over'

  return (
    <div class="table" style={{ '--me': colours[me] }}>
      <div class="sea"><Board key={`${g.map}${g.nums}`} game={g} colours={colours} targets={targets} controls /></div>

      <div key={`${g.turn}${g.phase}`} class={`prompt ${asked ? 'mine' : ''}`} role="status">{over ? `${g.players[g.turn].name} lit the Reach` : prompt(g, me, mode, state.seats)}
        {ends !== null && <Clock ends={ends} />}
        {mode && main && <button class="link" onClick={() => setMode(null)}>Cancel</button>}
      </div>

      <aside>
        {g.players.map((p, s) => (
          <div id={`seat${s}`} class={`seat ${waitingOn(g).includes(s) ? 'active' : ''}`} style={{ '--c': colours[s] }}>
            <span class="light" title={`${p.light} light`}>{p.light}</span>
            <div><b>{p.name}{s === me && ' (you)'}</b>
              <small><span>{p.cards} {p.cards === 1 ? 'resource' : 'resources'}</span><span>{p.omenCount} {p.omenCount === 1 ? 'card' : 'cards'}</span></small>
              <small class="awards">{!state.seats[s].online && <em class="away">Away</em>}{g.span?.seat === s && <em>Long Span {g.span.len}</em>}{g.breaker === s && <em>Stormbreaker {p.calls}</em>}</small>
            </div>
          </div>
        ))}
        <p class="paper vault"><b>Bank</b><Left bank={g.bank} /></p>
        <div class="paper chronicle"><Log g={g} colours={colours} count={7} /></div>
        <nav><button class="chip" onClick={() => setPanel(panel === 'settings' ? null : 'settings')}>Settings</button><button class="chip only-small" onClick={() => setPanel(panel === 'log' ? null : 'log')}>Log</button><button class="chip" onClick={() => setPanel(panel === 'help' ? null : 'help')}>How to play</button></nav>
      </aside>

      <footer>
        <div class="hand">
          {hand.map((n, r) => <div id={`card${r}`} class={`card r${r} ${n ? '' : 'none'}`}><Icon res={r} label={false} /><span>{RES[r]}</span><b key={n}>{n}</b></div>)}
          {playable(my.omens).map((o) => <button class="card omen" disabled={!o.ok} title={OMENS[o.type][1]} onClick={() => setPanel(o.type)}><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l2.5 7.500L22 12l-7.500 2.5L12 22l-2.5-7.500L2 12l7.500-2.5z" fill="#ffd970" /></svg><span>{OMENS[o.type][0]}</span></button>)}
        </div>
        <div class="builds">
          {PIECES.map((p) => (
            <button class={`build ${mode === p ? 'on' : ''}`} disabled={!canBuild(p)} aria-pressed={mode === p} onClick={() => setMode(mode === p ? null : p)} title={`${left[p]} left`}>
              <span>{p}</span><Cards hand={COST[p]} />
            </button>
          ))}
          <button class="build" disabled={!main || !g.deck || !has(hand, COST.card)} onClick={() => act({ t: 'omen' })} title={`${g.deck} left`}><span>card</span><Cards hand={COST.card} /></button>
        </div>
        <div class="turn">
          {g.roll && <Dice roll={g.roll} />}
          <div class="acts">
            {main && !g.offer && <button class="plain" disabled={!sum(hand)} onClick={() => setPanel(panel === 'trade' ? null : 'trade')}>Trade</button>}
            {mine && g.phase === 'roll' && <button class="go big" onClick={() => act({ t: 'roll' })}>Roll dice</button>}
            {main && <button class="go big" onClick={() => act({ t: 'end' })}>End turn</button>}
          </div>
        </div>
      </footer>

      {g.phase === 'toll' && g.owes.includes(me) && <Toll hand={hand} act={act} />}
      {g.offer && <Offer g={g} me={me} act={act} />}
      {stormHex !== null && <Sheet title="Take a card from" close={() => setStormHex(null)}>
        <div class="row">{victims(stormHex).map((s) => <button class="go" style={{ background: colours[s] }} onClick={() => act({ t: 'storm', hex: stormHex, from: s })}>{g.players[s].name}</button>)}</div>
      </Sheet>}
      {panel === 'help' && <Help close={() => setPanel(null)} />}
      {panel === 'log' && <Sheet title="Log" close={() => setPanel(null)}><Log g={g} colours={colours} /></Sheet>}
      {panel === 'settings' && <Sheet title="Settings" close={() => setPanel(null)}>
        <ColourPicker seats={state.seats} you={me} send={send} />
        <button class="plain" aria-pressed={!muted} onClick={toggleMute}>Sound is {muted ? 'off' : 'on'}</button>
        {state.host && <><h3>Host</h3><HostControls playing send={send} /></>}
      </Sheet>}
      {panel === 'trade' && main && !g.offer && <Trade g={g} me={me} act={act} close={() => setPanel(null)} />}
      {(panel === 'windfall' || panel === 'festival') && <Choose title={OMENS[panel][0]} note={OMENS[panel][1]} count={panel === 'windfall' ? 2 : 1} bank={panel === 'windfall' ? g.bank : undefined} close={() => setPanel(null)}
        done={([res, res2]) => { act({ t: 'play', card: panel, res, res2 }); setPanel(null) }} />}
      {(panel === 'stormcaller' || panel === 'tailwind') && <Sheet title={OMENS[panel][0]} close={() => setPanel(null)}>
        <p>{OMENS[panel][1]}</p><button class="go" onClick={() => { act({ t: 'play', card: panel }); setPanel(null) }}>Play {OMENS[panel][0]}</button>
      </Sheet>}
      {over && <Victory g={g} me={me} colours={colours} again={state.host ? () => send({ t: 'lobby' }) : undefined} />}
    </div>
  )
}
