import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { MapId } from '../shared/board.ts'
import {
  CARDS, COST, LIMIT, RES, bankRate, townSpots, roadSpots, has, lighthouseSpots, list, named, piecesLeft, robberVictims, sum, discard, waitingOn,
} from '../shared/engine.ts'
import type { Action, Deal, Hand, DevCard, Penalty, Roll, View } from '../shared/engine.ts'
import { COLOURS } from '../shared/messages.ts'
import type { FromClient, RoomState } from '../shared/messages.ts'
import { Board, islandOnScreen } from './board.tsx'
import type { Targets } from './board.tsx'
import { Cards, Help, Sheet, share } from './help.tsx'
import { Icon } from './icons.tsx'
import { HostControls, Invite, Timer } from './settings.tsx'
import { useMute, useSounds } from './sound.ts'
import { Victory } from './victory.tsx'

type Piece = 'road' | 'town' | 'lighthouse'
type Panel = 'trade' | 'help' | 'log' | 'settings' | DevCard | null
const PIECES: Piece[] = ['road', 'town', 'lighthouse']
const title = document.title
const empty = (): Hand => [0, 0, 0, 0, 0]
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** What the bank has left, zeros included. */
const Left = ({ bank }: { bank: Hand }) => <span class="cards">{bank.map((n, r) => <span class={n ? '' : 'out'}>{n}<Icon res={r} /></span>)}</span>

/** A count beside a player's name. Phones show only the picture and the number. */
const Stat = ({ art, n, word, award }: { art: string; n: number; word: string; award?: string | false }) => (
  <span class={award ? 'award' : ''} title={`${n} ${word}${award ? `, holds the ${award}` : ''}`}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={art} /></svg>{n}<span class="word"> {award || word}</span></span>
)

const PIPS = [[4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]]
/** The last roll. With `go`, clicking the dice rolls them. */
const Dice = ({ roll, go }: { roll: Roll | null; go?: { onClick: (e: MouseEvent) => void; 'aria-disabled': boolean } }) => (
  <button class="dice" disabled={!go} {...go} aria-label={go || !roll ? 'Roll the dice' : `Rolled ${roll.dice[0] + roll.dice[1]}`}>
    {(roll?.dice ?? [1, 6]).map((n, d) => (
      <svg key={`${roll?.id}-${d}`} viewBox="0 0 60 60" class={`die d${d}`}>
        <rect x="3" y="6" width="54" height="52" rx="13" fill={d ? '#c98a4b' : '#3b2358'} /><rect x="3" y="2" width="54" height="52" rx="13" fill={d ? '#fff1d6' : '#6b47a0'} />
        {PIPS[n - 1].map((p) => <circle cx={16 + (p % 3) * 14} cy={14 + Math.floor(p / 3) * 14} r="4.8" fill={d ? '#4a2a5e' : '#ffd970'} />)}
      </svg>
    ))}
  </button>
)

/** Sends each gained card from its island to your hand, or to the other player who earned it. */
function useFlights(map: MapId, roll: Roll | null, me: number) {
  const seen = useRef(roll?.id)
  useEffect(() => {
    if (!roll || roll.id === seen.current) return
    seen.current = roll.id
    if (still()) return
    roll.gains.forEach((gain, i) => {
      const from = islandOnScreen(map, gain.hex), to = document.getElementById(gain.seat === me ? `card${gain.res}` : `seat${gain.seat}`)!.getBoundingClientRect()
      const chip = document.createElement('div')
      chip.className = `flight r${gain.res}`
      chip.append(document.querySelectorAll('.vault .icon')[gain.res].cloneNode(true))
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

/** Chooses how many of each resource. `held` shows how many you have. */
const Steppers = ({ value, held, max, set }: { value: Hand; held?: Hand; max: (r: number) => number; set: (h: Hand) => void }) => {
  const change = (r: number, d: number) => set(value.map((n, i) => (i === r ? n + d : n)))
  return (
    <div class="steppers">
      {value.map((n, r) => (
        <div class={n ? 'on' : ''}>
          <button aria-label={`More ${RES[r]}`} disabled={n >= max(r)} onClick={() => change(r, 1)}><Icon res={r} label={false} /><b>{n}</b>{held && <small>of {held[r]}</small>}</button>
          <button class="less" aria-label={`Less ${RES[r]}`} disabled={!n} onClick={() => change(r, -1)}>−</button>
        </div>
      ))}
    </div>
  )
}

function Trade({ g, me, act, close }: { g: View; me: number; act: (a: Action) => void; close: () => void }) {
  const [bank, setBank] = useState(false), [from, setFrom] = useState<number>()
  const [give, setGive] = useState(empty), [get, setGet] = useState(empty)
  const hand = g.players[me].hand!, rate = (r: number) => bankRate(g, me, r)
  return (
    <Sheet title="Trade" close={close}>
      <div class="tabs">{['With players', 'With the bank'].map((name, i) => <button aria-pressed={bank === !!i} onClick={() => setBank(!!i)}>{name}</button>)}</div>
      {bank ? <>
        <h3>You give</h3>
        <div class="picks">{RES.map((name, r) => <button class={`card r${r}`} aria-pressed={from === r} disabled={hand[r] < rate(r)} onClick={() => setFrom(r)}><Icon res={r} label={false} /><span>{rate(r)} {name}</span></button>)}</div>
        <h3>You get</h3>
        <div class="picks">{RES.map((name, r) => <button class={`card r${r}`} disabled={from === undefined || from === r || !g.bank[r]} onClick={() => { act({ t: 'bank', give: from!, get: r }); close() }}><Icon res={r} label={false} /><span>1 {name}</span></button>)}</div>
        <p class="quiet">{hand.some((n, r) => n >= rate(r)) ? 'The number is your rate. A town beside a dock lowers it.' : 'You don’t have enough of any one resource yet.'}</p>
      </> : <>
        <h3>You give</h3><Steppers value={give} held={hand} max={(r) => (get[r] ? 0 : hand[r])} set={setGive} />
        <h3>You get</h3><Steppers value={get} max={(r) => (give[r] ? 0 : 9)} set={setGet} />
        <button class="go" disabled={!sum(give) || !sum(get)} onClick={() => { act({ t: 'offer', give, get }); close() }}>Offer to players</button>
      </>}
    </Sheet>
  )
}

const Terms = ({ give, get }: Deal) => <p class="swap"><span>You give</span><Cards hand={give} /><span>You get</span><Cards hand={get} /></p>

/** Another player's terms for whoever's turn it is. */
function Counter({ title = 'Counter-offer', start, hand, act, close }: { title?: string; start: Deal; hand: Hand; act: (a: Action) => void; close: () => void }) {
  const [give, setGive] = useState(start.give.map((n, r) => Math.min(n, hand[r]))), [get, setGet] = useState(start.get)
  return (
    <Sheet title={title} close={close}>
      <h3>You give</h3><Steppers value={give} held={hand} max={(r) => (get[r] ? 0 : hand[r])} set={setGive} />
      <h3>You get</h3><Steppers value={get} max={(r) => (give[r] ? 0 : 9)} set={setGet} />
      <button class="go" disabled={!sum(give) || !sum(get)} onClick={() => { act({ t: 'counter', give, get }); close() }}>Send {title === 'Counter-offer' ? 'counter-offer' : 'proposal'}</button>
    </Sheet>
  )
}

function Offer({ g, me, act }: { g: View; me: number; act: (a: Action) => void }) {
  const [countering, setCountering] = useState(false)
  const o = g.offer!, hand = g.players[me].hand!, them = g.players[g.turn].name, proposed = !sum(o.give) // nobody has answered an offer; others started this
  if (g.turn === me) {
    return (
      <Sheet title={proposed ? 'Trade proposals' : 'Your offer'}>
        {!proposed && <Terms {...o} />}
        {g.players.map((p, s) => {
          const deal = o.counters[s], yes = o.replies[s]
          if (s === me || (proposed && !deal)) return
          return (
            <div class="answer">
              <p><b>{p.name}</b> {deal ? <span class="swap-line">wants <Cards hand={deal.give} /> for <Cards hand={deal.get} /></span> : <span class="quiet">{yes ? 'says yes' : yes === false ? 'says no' : 'is deciding'}</span>}</p>
              {(deal || yes) && <button class="go" disabled={!has(hand, (deal ?? o).give)} onClick={() => act({ t: 'accept', seat: s })}>Trade</button>}
            </div>
          )
        })}
        <button class="plain" onClick={() => act({ t: 'withdraw' })}>{proposed ? 'No thanks' : 'Withdraw offer'}</button>
      </Sheet>
    )
  }
  const mine: Deal = { give: o.get, get: o.give }, sent = o.counters[me], reply = o.replies[me]
  if (!sent && (proposed || reply === false)) return null // the Trade button still lets them suggest something else
  if (countering) return <Counter start={sent ? { give: sent.get, get: sent.give } : mine} hand={hand} act={act} close={() => setCountering(false)} />
  return (
    <Sheet title={proposed ? 'Your proposal' : `${them} offers a trade`}>
      <Terms {...(sent ? { give: sent.get, get: sent.give } : mine)} />
      {sent ? <p class="quiet">You sent this to {them}, who decides.</p>
        : reply && <p class="quiet">You accepted. {them} decides who to trade with.</p>}
      <div class="row">
        {!sent && reply === undefined && <button class="go" disabled={!has(hand, o.get)} onClick={() => act({ t: 'reply', yes: true })}>Accept</button>}
        <button class="plain" disabled={!sum(hand)} onClick={() => setCountering(true)}>{sent ? 'Change it' : 'Counter-offer'}</button>
        <button class="plain" onClick={() => act({ t: 'reply', yes: false })}>{sent || reply ? 'Back out' : 'Decline'}</button>
      </div>
    </Sheet>
  )
}

/** What a card does, and the choices for playing it unless `why` says it can't be played yet. */
function Play({ card, why, bank, act, close }: { card: DevCard; why: string | null; bank: Hand; act: (a: Action) => void; close: () => void }) {
  const [first, setFirst] = useState<number>()
  const [name, does] = CARDS[card], two = card === 'plenty'
  const play = (res?: number, res2?: number) => { act({ t: 'play', card, res, res2 }); close() }
  return (
    <Sheet title={name} close={close}>
      <p>{does}{first !== undefined && ` First: ${RES[first]}. Choose one more.`}</p>
      {why ? <p class="quiet">{why}</p> : two || card === 'monopoly'
        ? <div class="picks">{RES.map((res, r) => <button class={`card r${r}`} disabled={two && bank[r] <= Number(first === r)} onClick={() => (!two ? play(r) : first === undefined ? setFirst(r) : play(first, r))}><Icon res={r} label={false} /><span>{res}</span></button>)}</div>
        : <button class="go" onClick={() => play()}>Play {name}</button>}
    </Sheet>
  )
}

function Discard({ hand, rule, act }: { hand: Hand; rule: Penalty; act: (a: Action) => void }) {
  const [cards, setCards] = useState(empty)
  const n = sum(cards), owed = discard(sum(hand), rule)
  return (
    <Sheet title="The robber strikes">
      <p>You hold more than {rule.safe} resources, so you give up {share(rule.loss)}. Choose {owed}.</p>
      <Steppers value={cards} held={hand} max={(r) => (n < owed ? hand[r] : cards[r])} set={setCards} />
      <button class="go" disabled={n !== owed} onClick={() => act({ t: 'discard', cards })}>{n === owed ? 'Give up these resources' : `${n} of ${owed} chosen`}</button>
    </Sheet>
  )
}

/** Keeps the screen on while the game is in view, where the browser allows it. */
function useAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined
    const hold = async () => { if (!document.hidden) lock = await navigator.wakeLock?.request('screen').catch(() => undefined) }
    void hold()
    document.addEventListener('visibilitychange', hold)
    return () => { document.removeEventListener('visibilitychange', hold); void lock?.release() }
  }, [])
}

/** Counts down to `ends`. It isn't announced, because it changes every second. */
function Clock({ ends }: { ends: number }) {
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 250); return () => clearInterval(t) }, [])
  const left = Math.max(0, Math.ceil((ends - Date.now()) / 1000))
  return <span class={`clock ${left <= 10 ? 'low' : ''}`} role="timer" aria-live="off">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>
}

const Log = ({ g, colours }: { g: View; colours: string[] }) => (
  <ol class="log">{g.log.toReversed().map((l) => <li key={l.id}><b style={{ '--c': colours[l.seat] }}>{g.players[l.seat].name}</b> {l.text}</li>)}</ol>
)

function prompt(g: View, me: number, mode: Piece | null, seats: RoomState['seats']) {
  const mine = waitingOn(g).includes(me)
  if (!mine) {
    const away = waitingOn(g).filter((s) => !seats[s].online)
    if (away.length) return `Waiting for ${list(away.map((s) => g.players[s].name))} to reconnect`
    const names = list(waitingOn(g).map((s) => g.players[s].name))
    if (g.phase === 'discard' && g.turn === me) return `You move the robber next. Waiting for ${names} to give up resources`
    return g.phase === 'setup' ? `${names} is settling in` : g.phase === 'discard' ? `Waiting for ${names} to give up resources` : `${names}’s turn`
  }
  if (g.phase === 'setup') return g.setupVert === null ? `Place your ${g.setup < g.players.length ? 'first' : 'second'} town` : 'Add a road beside it'
  if (g.phase === 'robber') return 'Choose where the robber goes. It blocks that island'
  if (g.freeRoads) return `Place ${g.freeRoads} free ${g.freeRoads > 1 ? 'roads' : 'road'}`
  if (g.phase === 'roll') return 'Your turn. Roll the dice'
  if (g.phase === 'discard') return `The robber strikes. Give up ${share(g.loss)}`
  return mode ? `Choose where to build your ${mode}` : 'Trade, build or end your turn'
}

export function Table({ state, game: g, send }: { state: RoomState; game: View; send: (m: FromClient) => void }) {
  const me = state.you, watching = me < 0
  const hand = g.players[me]?.hand ?? empty(), cards = g.players[me]?.devs ?? [] // empty for someone watching
  const mine = g.turn === me
  const main = mine && g.phase === 'main'
  const [mode, setMode] = useState<Piece | null>(null)
  const [panel, setPanel] = useState<Panel>(null)
  const [chosen, setChosen] = useState<number>() // on a touch screen, the spot waiting to be confirmed
  const [robberHex, setRobberHex] = useState<number | null>(null)
  const since = useRef(0) // when this step began
  const act = (action: Action) => send({ t: 'act', action })
  const colours = state.seats.map((s) => COLOURS[s.colour][1])
  const ends = useMemo(() => state.left === null ? null : Date.now() + state.left, [state])
  const [muted, toggleMute] = useMute()
  useFlights(g.map, g.roll, me)
  useSounds(g, me)
  useEffect(() => { setMode(null); setRobberHex(null); since.current = Date.now(); setPanel((p) => (p === 'trade' ? null : p)) }, [g.phase, g.turn])
  const asked = waitingOn(g).includes(me)
  useAwake()
  useEffect(() => { if (asked) navigator.vibrate?.(150) }, [asked])
  useEffect(() => {
    document.title = asked ? 'Your move · Catan' : title
    return () => { document.title = title }
  }, [asked])

  const spots = { road: roadSpots(g, me, g.setupVert), town: townSpots(g, me, g.phase === 'setup'), lighthouse: lighthouseSpots(g, me) }
  const left = piecesLeft(g, me)
  /** Why this can't be built or bought now, if it can't. */
  const unable = (what: Piece | 'card') => {
    if (!mine) return 'You can build on your own turn.'
    if (!main) return g.phase === 'roll' ? 'Roll the dice first.' : 'Finish this step first.'
    if (!has(hand, COST[what])) return `You still need ${named(COST[what].map((n, r) => Math.max(0, n - hand[r])))}.`
    if (what === 'card') return g.deck ? null : 'There are no cards left.'
    if (!left[what]) return `You’ve used all your ${what}s.`
    if (spots[what].length) return null
    return { road: 'You have nowhere to add a road.', lighthouse: 'You need a town to turn into a lighthouse.', town: 'Add a road first. A town needs a free corner on your road, two edges from any other town.' }[what]
  }
  const [note, setNote] = useState('')
  useEffect(() => setNote(''), [state])
  /** A button that says why when it can't be used yet. */
  const unless = (why: string | null | false, go: (e: MouseEvent) => void) => ({ 'aria-disabled': !!why, onClick: (e: MouseEvent) => (why ? setNote(why) : (setNote(''), go(e))) })
  const finish = g.freeRoads > 0 && 'Place your free roads first.'
  const roll = mine && g.phase === 'roll' ? unless(finish, (e) => { if (e.detail < 2) act({ t: 'roll' }) /* once for a double click */ }) : undefined
  const victims = (hex: number) => robberVictims(g, hex, me, (s) => g.players[s].cards)

  useEffect(() => setChosen(undefined), [g.phase, g.turn, g.setupVert, g.freeRoads, mode])
  let targets: Targets | undefined
  const building: Piece | null = !mine ? null : g.phase === 'setup' ? (g.setupVert === null ? 'town' : 'road')
    : g.freeRoads && (main || g.phase === 'roll') ? 'road' : mode && !unable(mode) ? mode : null
  if (building) targets = {
    kind: building === 'road' ? 'edge' : 'vert', ids: spots[building], label: `Build a ${building}`,
    pick: (at) => { act({ t: building, at }); setMode(null) },
  }
  else if (mine && (g.phase === 'robber' || g.phase === 'discard') && robberHex === null) targets = {
    kind: 'hex', ids: [-1, ...g.terrain.keys()].filter((i) => i !== g.robber), label: 'Send the robber to',
    pick: (hex) => { const v = victims(hex); if (g.phase === 'discard') setNote('You can move the robber once everyone has given up their resources.'); else if (v.length > 1) setRobberHex(hex); else act({ t: 'robber', hex, from: v[0] }) },
  }

  const place = g.phase === 'discard' ? undefined : targets?.pick
  if (targets && place && matchMedia('(pointer: coarse)').matches) Object.assign(targets, { chosen, pick: (id: number) => (id === chosen ? place(id) : setChosen(id)) })

  const devs = (Object.keys(CARDS) as DevCard[]).map((type) => ({ type, held: cards.filter((o) => o.type === type) })).filter((o) => o.held.length)
  /** Why this card can't be played now, if it can't. */
  const held = (type: DevCard) => {
    if (type === 'point') return 'You don’t need to play it.'
    if (!cards.some((o) => o.type === type && o.turn < g.turnNo)) return 'You can play it from your next turn.'
    if (!mine || (!main && g.phase !== 'roll')) return 'You can play it on your turn.'
    return g.played ? 'You’ve already played a card this turn.' : null
  }
  const hidden = cards.filter((o) => o.type === 'point').length
  const bought = useRef(cards.length)
  useEffect(() => { // shows a new card as soon as it's bought
    if (cards.length > bought.current) setPanel(cards.at(-1)!.type)
    bought.current = cards.length
  }, [cards.length])
  const over = g.phase === 'over'
  const canPropose = g.phase === 'main' && !g.offer?.counters[me] && (!g.offer || !sum(g.offer.give) || g.offer.replies[me] === false)
  const offered = !!g.offer && sum(g.offer.give) > 0 // rather than only proposals from other players

  return (
    <div class="table" style={{ '--me': colours[me] ?? '#fff4e0' }}>
      <div class="sea"><Board key={`${g.map}${g.nums}`} game={g} names={g.players.map((p) => p.name)} colours={colours} targets={targets} controls /></div>

      <div key={`${g.turn}${g.phase}`} class={`prompt ${asked ? 'mine' : ''}`} role="status">{over ? `${g.players[g.turn].name} won` : prompt(g, me, mode, state.seats)}
        {ends !== null && <Clock ends={ends} />}
        {place && chosen !== undefined && <button class="go here" onClick={() => place(chosen)}>{g.phase === 'robber' ? 'Send here' : 'Build here'}</button>}
        {mode && main && <button class="link" onClick={() => setMode(null)}>Cancel</button>}
      </div>

      <div class="latest" role="log">{g.log.slice(-6).map((l) => <p key={l.id}><b>{g.players[l.seat].name}</b> {l.text}</p>)}</div>

      <aside>
        <p class="goal">First to {g.goal} victory points wins{hidden > 0 && !over && `. ${hidden} of yours is hidden`}{state.watching > 0 && <span>{state.watching} watching</span>}</p>
        {g.players.map((p, s) => (
          <div id={`seat${s}`} class={`seat ${waitingOn(g).includes(s) ? 'active' : ''}`} style={{ '--c': colours[s] }}>
            <span class="points" title={`${p.points} victory points${hidden && s === me ? `, ${hidden} hidden from the others` : ''}`}>{p.points}</span>
            <div><b>{p.name}{s === me && ' (you)'}{!state.seats[s].online && <em class="away"> Away</em>}</b>
              <small class="stats">
                <Stat art="M4 3h9v14H4zM15 6l5 1.5-4 13-7-2h6z" n={p.cards} word={p.cards === 1 ? 'resource' : 'resources'} />
                <Stat art="M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z" n={p.devCount} word={p.devCount === 1 ? 'card' : 'cards'} />
                <Stat art="M7 2h10l5 20h-7l-1-5h-4l-1 5H2zM10.7 6l-.4 3h3.4l-.4-3z" n={p.road} word="road length" award={g.longest?.seat === s && 'Longest Road'} />
                <Stat art="M12 1l9 4v7c0 5-4 9-9 11-5-2-9-6-9-11V5z" n={p.knights} word={p.knights === 1 ? 'Knight' : 'Knights'} award={g.army === s && 'Largest Army'} />
              </small>
            </div>
          </div>
        ))}
        <p class="paper vault"><b>Bank</b><Left bank={g.bank} /></p>
        <div class="paper chronicle" tabIndex={0} role="region" aria-label="Log"><Log g={g} colours={colours} /></div>
        <nav><button class="chip" onClick={() => setPanel(panel === 'settings' ? null : 'settings')}>Settings</button><button class="chip only-small" onClick={() => setPanel(panel === 'log' ? null : 'log')}>Log</button><button class="chip" onClick={() => setPanel(panel === 'help' ? null : 'help')}>How to play</button></nav>
      </aside>

      <footer>
        {watching ? <p class="spectator"><b>You’re watching.</b> You can take a seat when everyone is back in the lobby.</p> : <>
        <div class="hand">
          {hand.map((n, r) => <div id={`card${r}`} class={`card r${r} ${n ? '' : 'none'}`}><Icon res={r} label={false} /><span>{RES[r]}</span><b key={n}>{n}</b></div>)}
          {devs.map(({ type, held: { length } }) => <button class={`card dev ${held(type) ? 'later' : ''}`} onClick={() => setPanel(panel === type ? null : type)}><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z" fill="#ffd970" /></svg><span>{CARDS[type][0]}</span>{length > 1 && <b>{length}</b>}</button>)}
        </div>
        <div class="builds">
          {PIECES.map((p) => (
            <button class={`build ${mode === p ? 'on' : ''}`} {...unless(unable(p), () => setMode(mode === p ? null : p))} aria-pressed={mode === p}>
              <span>{p}</span><Cards hand={COST[p]} /><small>{left[p] ? `${left[p]} of ${LIMIT[p]} left` : 'None left'}</small>
            </button>
          ))}
          <button class="build" {...unless(unable('card'), () => act({ t: 'card' }))}><span>card</span><Cards hand={COST.card} /><small>{g.deck ? `${g.deck} in the deck` : 'None left'}</small></button>
        </div>
        </>}
        <div class="turn">
          {(g.roll || roll) && <Dice roll={g.roll} go={roll} />}
          {!watching && <div class="acts">
            {g.phase === 'main' && !g.freeRoads && (mine ? !offered : canPropose) && <button class="plain" {...unless(!sum(hand) && 'You have nothing to trade.', () => setPanel(panel === 'trade' ? null : 'trade'))}>Trade</button>}
            {roll && <button class="go big" {...roll}>Roll dice</button>}
            {main && <button class="go big" {...unless(finish, () => { if (Date.now() - since.current > 800) act({ t: 'end' }) /* not the second tap of a double tap on Roll */ })}>End turn</button>}
          </div>}
        </div>
      </footer>

      {g.phase === 'discard' && g.owes.includes(me) && <Discard hand={hand} rule={g} act={act} />}
      {!watching && g.offer && !(panel === 'trade' && !offered) && <Offer g={g} me={me} act={act} />}
      {g.phase === 'robber' && robberHex !== null && <Sheet title="Take a card from" close={() => setRobberHex(null)}>
        <div class="row">{victims(robberHex).map((s) => <button class="go" style={{ background: colours[s] }} onClick={() => act({ t: 'robber', hex: robberHex, from: s })}>{g.players[s].name}</button>)}</div>
      </Sheet>}
      {panel === 'help' && <Help rule={g} close={() => setPanel(null)} />}
      {panel === 'log' && <Sheet title="Log" close={() => setPanel(null)}><Log g={g} colours={colours} /></Sheet>}
      {panel === 'settings' && <Sheet title="Settings" close={() => setPanel(null)}>
        <button class="plain" aria-pressed={!muted} onClick={toggleMute}>Sound is {muted ? 'off' : 'on'}</button>
        {state.host && <><h3>Host</h3><Invite /><Timer value={state.settings} set={(settings) => send({ t: 'settings', settings })} /><HostControls playing send={send} /></>}
      </Sheet>}
      {panel === 'trade' && main && !offered && <Trade g={g} me={me} act={act} close={() => setPanel(null)} />}
      {panel === 'trade' && !mine && canPropose && <Counter title={`Propose a trade to ${g.players[g.turn].name}`} start={{ give: empty(), get: empty() }} hand={hand} act={act} close={() => setPanel(null)} />}
      {panel && panel in CARDS && <Play key={panel} card={panel as DevCard} why={held(panel as DevCard)} bank={g.bank} act={act} close={() => setPanel(null)} />}
      {note && <p class="toast note" role="status">{note}</p>}
      {over && <Victory g={g} me={me} colours={colours} again={state.host ? () => send({ t: 'lobby' }) : undefined} />}
    </div>
  )
}
