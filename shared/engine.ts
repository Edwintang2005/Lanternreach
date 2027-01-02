import { MAPS } from './board.ts'
import type { MapId } from './board.ts'

/** Joins names as a sentence would: a, b and c. */
export const list = (names: string[]) => new Intl.ListFormat('en-GB').format(names)

export const RES = ['wood', 'brick', 'wool', 'grain', 'ore'] as const
export type Hand = number[]
export type DevCard = 'knight' | 'roads' | 'plenty' | 'monopoly' | 'point'
export type Rng = () => number

/** Development cards: what each is called and what it does. */
export const CARDS: Record<DevCard, [name: string, does: string]> = {
  knight: ['Knight', 'Move the robber and take a resource from someone beside it.'],
  roads: ['Road Building', 'Build two roads for free.'],
  plenty: ['Year of Plenty', 'Take any two resources from the bank.'],
  monopoly: ['Monopoly', 'Name a resource. Everyone else gives you all of theirs.'],
  point: ['Victory Point', 'Worth 1 victory point. It counts straight away, but only you can see it until the game ends.'],
}

export const COST = {
  road: [1, 1, 0, 0, 0],
  town: [1, 1, 1, 1, 0],
  lighthouse: [0, 0, 0, 2, 3],
  card: [0, 0, 1, 1, 1],
}
export const LIMIT = { road: 15, town: 5, lighthouse: 4 }
export const SUPPLY = { min: 5, max: 99 }
export const SAFE = [7, 9, 11, 13] // the most resources a hand can hold without losing any to a 7
export const LOSS = [2, 3, 0] // bigger hands lose one in this many, so 2 is half. 0 for none
export const GOALS = [8, 9, 10, 11, 12] // victory points needed to win. Any more and a crowded board can fill up first
export const TIMERS = [0, 30, 60, 90, 120, 180, 300] // seconds for each turn, 0 for no limit

interface Dock { edge: number; res: number } // res -1 accepts anything
interface Player {
  name: string
  hand: Hand
  devs: { type: DevCard; turn: number }[]
  knights: number
}
/** What a 7 costs each player, from `SAFE` and `LOSS`. */
export interface Penalty { safe: number; loss: number }
export interface Settings extends Penalty { map: MapId; supply: number; timer: number; goal: number; fair: boolean } // supply is how many of each resource exist, and fair deals the dice from a deck
export const DEFAULTS: Settings = { map: 'reach', supply: MAPS.reach.supply, timer: 60, safe: 7, loss: 2, goal: 10, fair: false }
/** Both sides are from the point of view of the player whose turn it is. Empty when others have proposed trades but that player has offered nothing. */
export interface Deal { give: Hand; get: Hand }
export interface Offer extends Deal { replies: Record<number, boolean>; counters: Record<number, Deal> }
export interface Roll { id: number; dice: [number, number]; gains: { seat: number; hex: number; res: number; n: number }[] }
/** `inside` is what the players named in `seats` read in place of `text`. */
interface Line { id: number; seat: number; text: string; inside?: { seats: number[]; text: string } }
/** A dealt board, before anyone has built on it. */
export type Layout = Pick<Game, 'map' | 'terrain' | 'nums' | 'docks'>
export interface Game extends Penalty {
  goal: number
  fair: boolean
  rolls: number[] // what is left of the fair dice deck
  map: MapId
  bank: Hand
  terrain: number[]
  nums: number[]
  docks: Dock[]
  robber: number // -1 is the Eye
  verts: ({ seat: number; lit: 1 | 2 } | null)[]
  edges: (number | null)[]
  players: Player[]
  first: number
  setup: number
  setupVert: number | null
  turn: number
  turnNo: number
  phase: 'setup' | 'roll' | 'discard' | 'robber' | 'main' | 'over'
  resume: 'roll' | 'main'
  owes: number[]
  deck: DevCard[]
  played: boolean
  freeRoads: number
  offer: Offer | null
  longest: { seat: number; len: number } | null
  army: number | null
  roll: Roll | null
  log: Line[]
}

export type Action =
  | { t: 'roll' } | { t: 'end' } | { t: 'card' } | { t: 'withdraw' }
  | { t: 'road'; at: number } | { t: 'town'; at: number } | { t: 'lighthouse'; at: number }
  | { t: 'discard'; cards: Hand }
  | { t: 'robber'; hex: number; from?: number }
  | { t: 'play'; card: DevCard; res?: number; res2?: number }
  | { t: 'bank'; give: number; get: number }
  | { t: 'offer'; give: Hand; get: Hand }
  | { t: 'reply'; yes: boolean }
  | { t: 'counter'; give: Hand; get: Hand } // from the sender's point of view
  | { t: 'accept'; seat: number }

export class RuleError extends Error {}
const need = (ok: unknown, msg: string): void => { if (!ok) throw new RuleError(msg) }

export const sum = (h: Hand) => h.reduce((a, b) => a + b, 0)
export const has = (h: Hand, cost: Hand) => cost.every((n, i) => h[i] >= n)
const add = (h: Hand, d: Hand, sign = 1) => d.forEach((n, i) => { h[i] += sign * n })

/** Hands over up to `n` of a resource, as far as the bank can cover it. */
function draw(g: Game, seat: number, res: number, n: number) {
  const got = Math.min(n, g.bank[res])
  g.bank[res] -= got
  g.players[seat].hand[res] += got
}
function pay(g: Game, seat: number, cost: Hand) {
  add(g.players[seat].hand, cost, -1)
  add(g.bank, cost)
}
const isRes = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < 5
const isHand = (h: unknown): h is Hand =>
  Array.isArray(h) && h.length === 5 && h.every((n) => Number.isInteger(n) && n >= 0 && n < 100)

function shuffle<T>(list: T[], rng: Rng): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** How many of the 36 dice rolls give this number. */
export const pips = (n: number) => 6 - Math.abs(7 - n)

const DECK: Record<DevCard, number> = { knight: 14, point: 5, roads: 2, plenty: 2, monopoly: 2 }
const BIG_DECK: Record<DevCard, number> = { knight: 20, point: 5, roads: 3, plenty: 3, monopoly: 3 }
/** What each map is dealt from: how many islands of each resource, how many of each number, and its docks (-1 takes anything). */
interface Mix { lands: Hand; nums: number[]; docks: number[]; deck: Record<DevCard, number> }
const SMALL: Mix = { lands: [5, 4, 4, 4, 4], nums: [2, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 10, 11, 11, 12], docks: [0, 1, 2, 3, 4, -1, -1, -1], deck: DECK }
const LARGE: Mix = {
  lands: [6, 6, 6, 6, 6], docks: [0, 1, 2, 3, 4, -1, -1, -1, -1, -1, -1, -1], deck: BIG_DECK,
  nums: [2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 8, 8, 8, 9, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12],
}
const MIX: Record<MapId, Mix> = {
  reach: SMALL,
  first: { lands: [4, 3, 4, 4, 3], nums: [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12], docks: [0, 1, 2, 3, 4, -1, -1, -1, -1], deck: DECK },
  drift: { lands: [4, 3, 3, 4, 4], nums: [2, 3, 4, 4, 5, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 10, 11, 12], docks: [0, 1, 2, 3, 4, -1, -1, -1], deck: DECK },
  crescent: SMALL,
  moth: { lands: [5, 5, 4, 5, 5], nums: [2, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 8, 8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 12], docks: [0, 1, 2, 3, 4, -1, -1, -1, -1], deck: DECK },
  great: {
    lands: [6, 5, 6, 6, 5], docks: [0, 1, 2, 2, 3, 4, -1, -1, -1, -1, -1], deck: BIG_DECK,
    nums: [2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 8, 8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12],
  },
  winds: LARGE, halo: LARGE, lace: LARGE,
}

/** Shuffles a list, then swaps pairs until `faults` finds nothing wrong, starting again if it gets stuck. */
function fair(list: number[], faults: (l: number[]) => number, rng: Rng): number[] {
  for (;;) {
    const l = shuffle(list, rng)
    let left = faults(l)
    for (let tries = 0; left && tries < 500; tries++) {
      const i = Math.floor(rng() * l.length), j = Math.floor(rng() * l.length);
      [l[i], l[j]] = [l[j], l[i]]
      const now = faults(l)
      if (now <= left) left = now
      else [l[i], l[j]] = [l[j], l[i]]
    }
    if (!left) return l
  }
}

/** How far apart the players' starting corners end up, in pips, if everyone takes the best one left when they place. */
function draftGap(map: MapId, nums: number[]) {
  const { VERTS, seats, across } = MAPS[map]
  const worth = VERTS.map((v) => v.hexes.reduce((t, h) => t + pips(nums[h]), 0))
  const totals = Array<number>(seats).fill(0)
  for (let i = 0; i < 2 * seats; i++) {
    const at = worth.indexOf(Math.max(...worth))
    totals[i < seats ? i : 2 * seats - 1 - i] += worth[at]
    for (const v of [at, ...VERTS[at].edges.map((e) => across(e, at))]) worth[v] = 0
  }
  return Math.max(...totals) - Math.min(...totals)
}

/** Deals a new board that is different every time but gives everyone a fair start. */
export function makeMap(map: MapId, rng: Rng): Layout {
  const { HEXES, EDGES, COAST } = MAPS[map]
  const { lands, nums: numbers, docks: kinds } = MIX[map]
  const count = <T>(l: T[], bad: (x: T, i: number) => unknown) => l.filter(bad).length
  const pairs = EDGES.flatMap((e) => (e.hexes.length === 2 ? [e.hexes] : []))

  // No three islands of one resource in a row or a clump.
  const terrain = fair(lands.flatMap((n, res) => Array<number>(n).fill(res)), (t) =>
    count(HEXES, (_, h) => count(pairs, ([a, b]) => (a === h || b === h) && t[a] === t[b]) > 1), rng)

  // Equal numbers, two reds or two of 2 and 12 never touch, no resource gets all the good or bad
  // numbers, and nobody is ahead or behind just because of when they place.
  const mean = numbers.reduce((t, n) => t + pips(n), 0) / numbers.length
  let nums: number[]
  do nums = fair(numbers, (l) =>
    count(pairs, ([a, b]) => l[a] === l[b] || (pips(l[a]) === pips(l[b]) && [1, 5].includes(pips(l[a]))))
    + count(lands, (n, res) => Math.abs(l.reduce((t, x, h) => t + (terrain[h] === res ? pips(x) : 0), 0) / n - mean) > 0.75), rng)
  while (draftGap(map, nums) > 1)

  const docks = shuffle(kinds, rng).map((res, i) => ({ res, edge: COAST[Math.floor((i * COAST.length) / kinds.length)] }))
  return { map, terrain, nums, docks }
}

export function newGame(names: string[], { map, supply, safe, loss, goal, fair }: Omit<Settings, 'timer'>, rng: Rng, layout = makeMap(map, rng)): Game {
  const first = Math.floor(rng() * names.length)
  const deck = Object.entries(MIX[map].deck).flatMap(([type, n]) => Array<DevCard>(n).fill(type as DevCard))
  return {
    ...layout, safe, loss, goal, fair, rolls: [],
    bank: Array<number>(5).fill(supply),
    robber: -1,
    verts: MAPS[map].VERTS.map(() => null),
    edges: MAPS[map].EDGES.map(() => null),
    players: names.map((name) => ({ name, hand: [0, 0, 0, 0, 0], devs: [], knights: 0 })),
    first, setup: 0, setupVert: null,
    turn: first, turnNo: 0, phase: 'setup', resume: 'main',
    owes: [], deck: shuffle(deck, rng), played: false, freeRoads: 0,
    offer: null, longest: null, army: null, roll: null,
    log: [{ id: 1, seat: first, text: 'places the first town' }],
  }
}

type Built = Pick<Game, 'map' | 'verts' | 'edges'>

export const townSpots = (g: Built, seat: number, setup = false) =>
  MAPS[g.map].VERTS.flatMap((v, i) =>
    !g.verts[i] && v.edges.every((e) => !g.verts[MAPS[g.map].across(e, i)]) && (setup || v.edges.some((e) => g.edges[e] === seat)) ? [i] : [])

export const roadSpots = (g: Built, seat: number, setupVert: number | null = null) =>
  MAPS[g.map].EDGES.flatMap((e, i) => {
    if (g.edges[i] !== null) return []
    if (setupVert !== null) return e.a === setupVert || e.b === setupVert ? [i] : []
    const joins = [e.a, e.b].some((v) => {
      const owner = g.verts[v]?.seat
      return owner === seat || (owner === undefined && MAPS[g.map].VERTS[v].edges.some((n) => g.edges[n] === seat))
    })
    return joins ? [i] : []
  })

export const lighthouseSpots = (g: Built, seat: number) =>
  g.verts.flatMap((b, i) => (b?.seat === seat && b.lit === 1 ? [i] : []))

export const piecesLeft = (g: Built, seat: number) => ({
  road: LIMIT.road - g.edges.filter((s) => s === seat).length,
  town: LIMIT.town - g.verts.filter((b) => b?.seat === seat && b.lit === 1).length,
  lighthouse: LIMIT.lighthouse - g.verts.filter((b) => b?.seat === seat && b.lit === 2).length,
})

export function bankRate(g: Built & Pick<Game, 'docks'>, seat: number, res: number) {
  let rate = 4
  for (const d of g.docks) {
    const { a, b } = MAPS[g.map].EDGES[d.edge]
    if (g.verts[a]?.seat !== seat && g.verts[b]?.seat !== seat) continue
    if (d.res === res) rate = 2
    else if (d.res === -1) rate = Math.min(rate, 3)
  }
  return rate
}

export const robberVictims = (g: Built, hex: number, seat: number, cards: (s: number) => number) =>
  [...new Set((MAPS[g.map].HEXES[hex]?.verts ?? []).flatMap((v) => g.verts[v]?.seat ?? []))].filter((s) => s !== seat && cards(s) > 0)

export function roadLength(g: Built, seat: number) {
  const { VERTS, across } = MAPS[g.map]
  const used = new Set<number>()
  const walk = (v: number): number => {
    let best = 0
    if (g.verts[v] && g.verts[v].seat !== seat && used.size) return 0
    for (const e of VERTS[v].edges) {
      if (g.edges[e] !== seat || used.has(e)) continue
      used.add(e)
      best = Math.max(best, 1 + walk(across(e, v)))
      used.delete(e)
    }
    return best
  }
  return Math.max(...VERTS.map((_, v) => walk(v)))
}

export function points(g: Game, seat: number, hidden = true) {
  let n = g.verts.reduce((t, b) => t + (b?.seat === seat ? b.lit : 0), 0)
  if (g.longest?.seat === seat) n += 2
  if (g.army === seat) n += 2
  if (hidden) n += g.players[seat].devs.filter((o) => o.type === 'point').length
  return n
}

function rescoreSpan(g: Game) {
  const lens = g.players.map((_, s) => roadLength(g, s))
  const best = Math.max(...lens)
  const holder = g.longest?.seat
  if (best < 5) g.longest = null
  else if (holder !== undefined && lens[holder] === best) g.longest = { seat: holder, len: best }
  else {
    const top = lens.flatMap((l, s) => (l === best ? [s] : []))
    g.longest = top.length === 1 ? { seat: top[0], len: best } : null
  }
  if (g.longest && g.longest.seat !== holder) say(g, g.longest.seat, 'now has the Longest Road')
}

const say = (g: Game, seat: number, text: string, inside?: Line['inside']) => {
  g.log.push({ id: (g.log.at(-1)?.id ?? 0) + 1, seat, text, inside })
  if (g.log.length > 100) g.log.shift()
}

/** Names what is in a hand, such as 2 wood and 1 ore. */
export const named = (h: Hand) => list(h.flatMap((n, r) => (n ? [`${n} ${RES[r]}`] : [])))

/** How many resources a hand of this size loses to a 7. */
export const discard = (cards: number, { safe, loss }: Penalty) => (loss && cards > safe ? Math.floor(cards / loss) : 0)

/** A trade needs something on each side, and its sender must hold what they give. */
function checkDeal({ give, get }: Deal, hand: Hand) {
  need(isHand(give) && isHand(get) && sum(give) && sum(get), 'Offer something and ask for something')
  need(give.every((n, i) => !n || !get[i]), 'You can’t ask for what you’re giving')
  need(has(hand, give), 'You don’t have those resources')
}

function rollDice(g: Game, rng: Rng) {
  // Like Catan's Event Cards: each of the 36 rolls is dealt once, with the last five left out so nobody can work out what's next.
  if (g.fair && g.rolls.length <= 5) g.rolls = shuffle([...Array(36).keys()], rng)
  const n = g.fair ? g.rolls.pop()! : Math.floor(rng() * 36)
  const dice: [number, number] = [1 + Math.floor(n / 6), 1 + (n % 6)]
  const total = dice[0] + dice[1]
  const roll: Roll = { id: (g.roll?.id ?? 0) + 1, dice, gains: [] }
  g.roll = roll
  if (total === 7) {
    say(g, g.turn, 'rolled 7')
    g.owes = g.players.flatMap((p, s) => (discard(sum(p.hand), g) ? [s] : []))
    g.resume = 'main'
    g.phase = g.owes.length ? 'discard' : 'robber'
    return
  }
  const due = MAPS[g.map].HEXES.flatMap((h, hex) =>
    g.nums[hex] !== total || g.robber === hex ? [] : h.verts.flatMap((v) => {
      const b = g.verts[v]
      return b ? [{ seat: b.seat, hex, res: g.terrain[hex], n: b.lit as number }] : []
    }))
  const short: string[] = []
  RES.forEach((name, res) => {
    const claims = due.filter((d) => d.res === res)
    if (claims.reduce((t, c) => t + c.n, 0) > g.bank[res]) {
      short.push(name)
      // If several players are owed more than is left, nobody is paid. One player takes what remains.
      if (new Set(claims.map((c) => c.seat)).size > 1) return
    }
    for (const c of claims) {
      const n = Math.min(c.n, g.bank[res])
      if (!n) continue
      draw(g, c.seat, res, n)
      roll.gains.push({ ...c, n })
    }
  })
  say(g, g.turn, `rolled ${total}${short.length ? `, but the bank ran short of ${list(short)}` : ''}`)
  g.players.forEach((_, s) => {
    const got = RES.map((_, res) => roll.gains.reduce((t, x) => t + (x.seat === s && x.res === res ? x.n : 0), 0))
    if (sum(got)) say(g, s, `collected ${named(got)}`)
  })
  g.phase = 'main'
}

function build(g: Game, seat: number, kind: 'road' | 'town' | 'lighthouse', at: number) {
  const setup = g.phase === 'setup'
  need(setup || g.phase === 'main' || (g.phase === 'roll' && kind === 'road' && g.freeRoads), 'You can build after rolling')
  const spots = kind === 'road' ? roadSpots(g, seat, setup ? g.setupVert : null)
    : kind === 'town' ? townSpots(g, seat, setup) : lighthouseSpots(g, seat)
  if (setup) need(kind === (g.setupVert === null ? 'town' : 'road'), 'Place a town, then a road beside it')
  need(spots.includes(at), `You can’t place a ${kind} there`)
  need(piecesLeft(g, seat)[kind] > 0, `You have no ${kind}s left`)
  const free = setup || (kind === 'road' && g.freeRoads > 0)
  if (!free) {
    need(has(g.players[seat].hand, COST[kind]), `You can’t afford a ${kind}`)
    pay(g, seat, COST[kind])
  }
  if (kind === 'road') g.edges[at] = seat
  else g.verts[at] = { seat, lit: kind === 'town' ? 1 : 2 }
  if (kind === 'road' && g.freeRoads) g.freeRoads = roadSpots(g, seat).length && piecesLeft(g, seat).road ? g.freeRoads - 1 : 0
  if (!setup) {
    say(g, seat, kind === 'lighthouse' ? 'raised a lighthouse' : `built a ${kind}`)
    return rescoreSpan(g)
  }
  const n = g.players.length
  if (kind === 'town') {
    g.setupVert = at
    if (g.setup >= n) for (const h of MAPS[g.map].VERTS[at].hexes) draw(g, seat, g.terrain[h], 1)
    return
  }
  g.setupVert = null
  g.setup++
  if (g.setup === 2 * n) {
    g.phase = 'roll'
    g.turn = g.first
  } else g.turn = (g.first + (g.setup < n ? g.setup : 2 * n - 1 - g.setup)) % n
}

function playCard(g: Game, seat: number, a: Extract<Action, { t: 'play' }>) {
  need(g.phase === 'main' || g.phase === 'roll', 'You can’t play that now')
  need(!g.played, 'Only one card each turn')
  need(a.card !== 'point', 'Victory points count by themselves')
  const me = g.players[seat]
  const i = me.devs.findIndex((o) => o.type === a.card && o.turn < g.turnNo)
  need(i >= 0, 'You can’t play that card yet')
  if (a.card === 'knight') {
    me.knights++
    if (me.knights >= 3 && (g.army === null || me.knights > g.players[g.army].knights) && g.army !== seat) {
      g.army = seat
      say(g, seat, 'now has the Largest Army')
    }
    g.resume = g.phase as 'roll' | 'main'
    g.phase = 'robber'
  } else if (a.card === 'roads') {
    need(roadSpots(g, seat).length && piecesLeft(g, seat).road, 'You have nowhere to build a road')
    g.freeRoads = Math.min(2, piecesLeft(g, seat).road)
  } else if (a.card === 'plenty') {
    need(isRes(a.res) && isRes(a.res2), 'Choose two resources')
    need(g.bank[a.res!] > 0 && g.bank[a.res2!] > (a.res === a.res2 ? 1 : 0), 'The bank doesn’t have those')
    draw(g, seat, a.res!, 1)
    draw(g, seat, a.res2!, 1)
  } else {
    need(isRes(a.res), 'Choose a resource')
    g.players.forEach((p, s) => {
      const n = s === seat ? 0 : p.hand[a.res!]
      p.hand[a.res!] -= n
      me.hand[a.res!] += n
      if (n) say(g, s, `gave ${me.name} ${n} ${RES[a.res!]}`)
    })
  }
  me.devs.splice(i, 1)
  g.played = true
  say(g, seat, `played ${CARDS[a.card][0]}${a.card === 'monopoly' ? ` for ${RES[a.res!]}` : ''}`)
}

/** Applies one action, changing `g`. Throws RuleError, in which case the caller must discard `g`. */
export function apply(g: Game, seat: number, a: Action, rng: Rng) {
  need(g.phase !== 'over', 'The game is over')
  const me = g.players[seat]
  if (a.t === 'discard') {
    need(g.phase === 'discard' && g.owes.includes(seat), 'You owe nothing')
    need(isHand(a.cards) && sum(a.cards) === discard(sum(me.hand), g) && has(me.hand, a.cards), `Choose ${discard(sum(me.hand), g)} resources`)
    pay(g, seat, a.cards)
    say(g, seat, `gave up ${named(a.cards)}`)
    g.owes = g.owes.filter((s) => s !== seat)
    if (!g.owes.length) g.phase = 'robber'
    return
  }
  if (a.t === 'reply') {
    need(g.offer && seat !== g.turn && (!a.yes || sum(g.offer.give)), 'There is no offer to answer')
    need(!a.yes || has(me.hand, g.offer!.get), 'You don’t have those resources')
    const o = g.offer!, real = sum(o.give) > 0
    o.replies[seat] = !!a.yes
    delete o.counters[seat]
    // It closes once nobody else might still trade.
    if (!g.players.some((_, s) => s !== g.turn && (o.counters[s] || (real && o.replies[s] !== false)))) {
      g.offer = null
      if (real) say(g, g.turn, 'had an offer turned down by everyone')
    }
    return
  }
  if (a.t === 'counter') {
    need(g.phase === 'main' && seat !== g.turn, 'You can’t propose a trade now')
    checkDeal(a, me.hand)
    g.offer ??= { give: [0, 0, 0, 0, 0], get: [0, 0, 0, 0, 0], replies: {}, counters: {} }
    delete g.offer.replies[seat]
    g.offer.counters[seat] = { give: a.get, get: a.give }
    say(g, seat, `proposed ${named(a.give)} for ${named(a.get)}`)
    return
  }
  need(seat === g.turn, 'It isn’t your turn')
  switch (a.t) {
    case 'road': case 'town': case 'lighthouse':
      build(g, seat, a.t, a.at)
      break
    case 'roll':
      need(g.phase === 'roll', 'You have already rolled')
      rollDice(g, rng)
      break
    case 'robber': {
      need(g.phase === 'robber', 'The robber isn’t moving now')
      need(Number.isInteger(a.hex) && a.hex >= -1 && a.hex < g.terrain.length && a.hex !== g.robber, 'Move the robber somewhere else')
      const victims = robberVictims(g, a.hex, seat, (s) => sum(g.players[s].hand))
      if (victims.length) {
        need(victims.includes(a.from!), 'Choose who to take a card from')
        const hand = g.players[a.from!].hand
        const pile = hand.flatMap((n, r) => Array<number>(n).fill(r))
        const r = pile[Math.floor(rng() * pile.length)]
        hand[r]--
        me.hand[r]++
        const from = g.players[a.from!].name
        say(g, seat, `moved the robber and took a resource from ${from}`, { seats: [seat, a.from!], text: `moved the robber and took 1 ${RES[r]} from ${from}` })
      } else say(g, seat, 'moved the robber')
      g.robber = a.hex
      g.phase = g.resume
      break
    }
    case 'play':
      playCard(g, seat, a)
      break
    default:
      need(g.phase === 'main', 'Roll first')
      mainAction(g, seat, a)
  }
  if (g.offer && !has(me.hand, g.offer.give)) g.offer = null // they spent what they were offering
  if (g.phase !== 'setup' && points(g, g.turn) >= g.goal) {
    g.phase = 'over'
    g.offer = null
    say(g, g.turn, 'won the game')
  }
}

function mainAction(g: Game, seat: number, a: Action) {
  const me = g.players[seat]
  switch (a.t) {
    case 'card':
      need(g.deck.length, 'There are no cards left')
      need(has(me.hand, COST.card), 'You can’t afford a card')
      pay(g, seat, COST.card)
      me.devs.push({ type: g.deck.pop()!, turn: g.turnNo })
      say(g, seat, 'bought a card')
      break
    case 'bank': {
      need(isRes(a.give) && isRes(a.get) && a.give !== a.get, 'Choose two different resources')
      const rate = bankRate(g, seat, a.give)
      need(me.hand[a.give] >= rate, `You need ${rate} ${RES[a.give]}`)
      need(g.bank[a.get] > 0, `The bank has no ${RES[a.get]} left`)
      me.hand[a.give] -= rate
      g.bank[a.give] += rate
      draw(g, seat, a.get, 1)
      say(g, seat, `traded ${rate} ${RES[a.give]} for 1 ${RES[a.get]}`)
      break
    }
    case 'offer':
      checkDeal(a, me.hand)
      g.offer = { give: a.give, get: a.get, replies: {}, counters: {} }
      say(g, seat, `offered ${named(a.give)} for ${named(a.get)}`)
      break
    case 'withdraw':
      if (g.offer) say(g, seat, sum(g.offer.give) ? 'withdrew an offer' : 'turned down the proposals')
      g.offer = null
      break
    case 'accept': {
      const deal = g.offer?.counters[a.seat] ?? (g.offer?.replies[a.seat] ? g.offer : null)
      need(deal, 'They haven’t agreed')
      const { give, get } = deal!
      const them = g.players[a.seat]
      need(has(me.hand, give) && has(them.hand, get), 'Someone no longer has those resources')
      add(me.hand, give, -1); add(them.hand, give)
      add(them.hand, get, -1); add(me.hand, get)
      g.offer = null
      say(g, seat, `traded ${named(give)} for ${named(get)} with ${them.name}`)
      break
    }
    case 'end':
      Object.assign(g, { offer: null, freeRoads: 0, played: false, phase: 'roll', turn: (g.turn + 1) % g.players.length, turnNo: g.turnNo + 1 })
      break
    default:
      throw new RuleError('Unknown action')
  }
}

/** The seats the game is waiting for. */
export const waitingOn = (g: Pick<Game, 'phase' | 'owes' | 'turn'>) =>
  g.phase === 'over' ? [] : g.phase === 'discard' ? g.owes : [g.turn]

/** The simplest legal move, used when someone runs out of time. */
export function idleMove(g: Game, seat: number, rng: Rng): Action {
  const pick = (list: number[]) => list[Math.floor(rng() * list.length)]
  switch (g.phase) {
    case 'setup':
      return g.setupVert === null ? { t: 'town', at: pick(townSpots(g, seat, true)) } : { t: 'road', at: pick(roadSpots(g, seat, g.setupVert)) }
    case 'roll': return { t: 'roll' }
    case 'discard': {
      const left = [...g.players[seat].hand], cards = [0, 0, 0, 0, 0]
      for (let i = discard(sum(left), g); i > 0; i--) {
        const r = left.indexOf(Math.max(...left))
        left[r]--
        cards[r]++
      }
      return { t: 'discard', cards }
    }
    case 'robber': {
      const hex = pick(g.terrain.flatMap((_, i) => (i === g.robber ? [] : [i])))
      return { t: 'robber', hex, from: robberVictims(g, hex, seat, (s) => sum(g.players[s].hand))[0] }
    }
    default: return { t: 'end' }
  }
}

/** Changes whenever the turn clock starts again: for each placement, each turn, and while resources are being given up. */
export const stage = (g: Game) => `${g.setup}.${g.turnNo}.${g.phase === 'discard'}`

/** Makes the simplest moves for whoever is holding up this stage, as long as `late` says their time has run out. */
export function timeUp(g: Game, late: (seat: number) => boolean, rng: Rng) {
  const now = stage(g)
  for (const seat of waitingOn(g).filter(late)) {
    say(g, seat, 'ran out of time')
    while (stage(g) === now && waitingOn(g).includes(seat)) apply(g, seat, idleMove(g, seat, rng), rng)
  }
}

/** What one player may see: other hands, other devs and the deck order are left out. Someone watching is -1, and sees no hands at all. */
export function viewFor(g: Game, me: number) {
  const over = g.phase === 'over', { rolls, ...open } = g
  return {
    ...open,
    deck: g.deck.length,
    log: g.log.map(({ id, seat, text, inside }) => ({ id, seat, text: inside?.seats.includes(me) ? inside.text : text })),
    players: g.players.map((p, s) => ({
      name: p.name, knights: p.knights,
      cards: sum(p.hand), devCount: p.devs.length,
      hand: s === me ? p.hand : null,
      devs: s === me || over ? p.devs : null,
      points: points(g, s, s === me || over),
      road: roadLength(g, s),
    })),
  }
}
export type View = ReturnType<typeof viewFor>
