import assert from 'node:assert/strict'
import test from 'node:test'
import { MAPS } from '../shared/board.ts'
import type { MapId } from '../shared/board.ts'
import { COST, DEFAULTS, LOSS, SAFE, apply, bankRate, townSpots, roadSpots, has, idleMove, lighthouseSpots, makeMap, newGame, piecesLeft, pips, points, roadLength, stage, timeUp, viewFor, waitingOn } from '../shared/engine.ts'
import type { Action, Game, DevCard } from '../shared/engine.ts'

const seeded = (s: number) => () => {
  s = (s + 0x6d2b79f5) | 0
  let t = Math.imul(s ^ (s >>> 15), 1 | s)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

function greedy(g: Game, s: number, rng: () => number): Action {
  const { VERTS } = MAPS[g.map]
  const p = g.players[s], left = piecesLeft(g, s)
  const worth = (v: number) => VERTS[v].hexes.reduce((t, h) => t + pips(g.nums[h]), 0)
  const best = (l: number[]) => l.reduce((a, b) => (worth(b) > worth(a) ? b : a))
  if (g.phase === 'setup' && g.setupVert === null) return { t: 'town', at: best(townSpots(g, s, true)) }
  if (g.phase !== 'main') return idleMove(g, s, rng)
  if (g.freeRoads) return { t: 'road', at: roadSpots(g, s)[0] }
  const spots = townSpots(g, s), up = lighthouseSpots(g, s), roads = roadSpots(g, s)
  if (up.length && left.lighthouse && has(p.hand, COST.lighthouse)) return { t: 'lighthouse', at: best(up) }
  if (spots.length && left.town && has(p.hand, COST.town)) return { t: 'town', at: best(spots) }
  const card = g.played ? undefined : p.devs.find((o) => o.type !== 'point' && o.turn < g.turnNo && (o.type !== 'plenty' || (g.bank[3] && g.bank[4])) && (o.type !== 'roads' || (roads.length && left.road)))
  if (card) return { t: 'play', card: card.type as DevCard, res: 3, res2: 4 }
  if (g.deck.length && has(p.hand, COST.card)) return { t: 'card' }
  if (!spots.length && roads.length && left.road && has(p.hand, COST.road)) return { t: 'road', at: roads[Math.floor(rng() * roads.length)] }
  const give = p.hand.findIndex((n, r) => n > bankRate(g, s, r))
  const get = p.hand.indexOf(Math.min(...p.hand.filter((_, r) => g.bank[r])))
  if (give >= 0 && get !== give && g.bank[get]) return { t: 'bank', give, get }
  return { t: 'end' }
}

test('each map has the expected shape and deals a fair board', () => {
  const shapes: Record<MapId, [islands: number, coast: number]> = {
    reach: [21, 36], first: [18, 30], drift: [18, 34], crescent: [21, 50], moth: [24, 50], great: [28, 38], winds: [30, 54], halo: [30, 42], lace: [30, 42],
  }
  for (const id of Object.keys(shapes) as MapId[]) {
    const { HEXES, COAST, EDGES } = MAPS[id]
    assert.deepEqual([HEXES.length, COAST.length], shapes[id], id)
    for (let seed = 0; seed < 100; seed++) {
      const { terrain, nums, docks } = makeMap(id, seeded(seed))
      assert.deepEqual([terrain.length, nums.length], [HEXES.length, HEXES.length], id)
      const touching = EDGES.flatMap((e) => (e.hexes.length === 2 ? [e.hexes] : []))
      assert.ok(touching.every(([a, b]) => nums[a] !== nums[b] && pips(nums[a]) + pips(nums[b]) < 10), `${id} ${seed}: reds or equal numbers touch`)
      assert.ok(HEXES.every((_, h) => touching.filter((p) => p.includes(h) && terrain[p[0]] === terrain[p[1]]).length < 2), `${id} ${seed}: a resource clumps`)
      assert.equal(new Set(docks.map((d) => d.edge)).size, docks.length)
    }
  }
})

test('whole games finish with sound state and no leaked secrets', () => {
  for (const map of Object.keys(MAPS) as MapId[]) for (const supply of [10, MAPS[map].supply]) {
  const turns: number[] = []
  for (let seed = 0; seed < 150; seed++) {
    const rng = seeded(seed), n = 2 + (seed % (MAPS[map].seats - 1))
    const g = newGame(['A', 'B', 'C', 'D', 'E', 'F'].slice(0, n), { map, supply, safe: SAFE[seed % SAFE.length], loss: LOSS[(seed >> 2) % LOSS.length], goal: 8 + (seed % 3), fair: seed % 4 > 1 }, rng), dealt = new Set<string>()
    for (let i = 0; g.phase !== 'over'; i++) {
      assert.ok(i < 6000, `seed ${seed} stalled`)
      const s = waitingOn(g)[0]
      const move = greedy(g, s, rng)
      apply(g, s, move, rng)
      if (g.fair && move.t === 'roll') {
        const key = `${Math.floor((g.roll!.id - 1) / 31)}: ${g.roll!.dice}`
        assert.ok(!dealt.has(key), 'fair dice repeat a roll before the deck is shuffled')
        dealt.add(key)
      }
      for (let r = 0; r < 5; r++) {
        assert.ok(g.bank[r] >= 0 && g.players.every((p) => p.hand[r] >= 0))
        assert.equal(g.bank[r] + g.players.reduce((t, p) => t + p.hand[r], 0), supply)
      }
    }
    assert.ok(points(g, g.turn) >= g.goal)
    turns.push(g.turnNo / n)
  }
  turns.sort((a, b) => a - b)
  console.log(`${map}, bank of ${supply}: median ${turns[75].toFixed(0)} rounds, range ${turns[0].toFixed(0)} to ${turns[149].toFixed(0)}`)
  }

  const g = newGame(['A', 'B'], DEFAULTS, seeded(1))
  g.players[1].hand = [1, 2, 3, 0, 0]
  g.players[1].devs = [{ type: 'point', turn: 0 }]
  const v = viewFor(g, 0)
  assert.equal(v.deck, 25)
  assert.ok(!('rolls' in v), 'the dice still to come are secret')
  assert.deepEqual([v.players[1].hand, v.players[1].devs, v.players[1].cards, v.players[1].points], [null, null, 6, 0])
})

test('a rival town cuts a road in two', () => {
  const g = newGame(['A', 'B'], DEFAULTS, seeded(2))
  const { HEXES, EDGES } = MAPS[g.map]
  const ring = HEXES[0].verts
  for (let i = 0; i < 5; i++) g.edges[EDGES.findIndex((e) => [e.a, e.b].includes(ring[i]) && [e.a, e.b].includes(ring[i + 1]))] = 0
  assert.equal(roadLength(g, 0), 5)
  g.verts[ring[2]] = { seat: 1, lit: 1 }
  assert.equal(roadLength(g, 0), 3)
})

test('the turn player can take another player’s terms', () => {
  const g = newGame(['A', 'B', 'C'], DEFAULTS, seeded(3)), rng = seeded(4)
  Object.assign(g, { phase: 'main', turn: 0 })
  g.players[0].hand = [2, 0, 0, 0, 0]
  g.players[1].hand = [0, 1, 0, 0, 0]
  apply(g, 0, { t: 'offer', give: [1, 0, 0, 0, 0], get: [0, 1, 0, 0, 0] }, rng)
  apply(g, 1, { t: 'counter', give: [0, 1, 0, 0, 0], get: [2, 0, 0, 0, 0] }, rng)
  apply(g, 0, { t: 'accept', seat: 1 }, rng)
  assert.deepEqual(g.players.slice(0, 2).map((p) => p.hand), [[0, 1, 0, 0, 0], [2, 0, 0, 0, 0]])
  // Someone else can also propose a trade when nothing has been offered.
  apply(g, 1, { t: 'counter', give: [1, 0, 0, 0, 0], get: [0, 1, 0, 0, 0] }, rng)
  assert.throws(() => apply(g, 1, { t: 'reply', yes: true }, rng))
  apply(g, 0, { t: 'accept', seat: 1 }, rng)
  assert.deepEqual(g.players.slice(0, 2).map((p) => p.hand), [[1, 0, 0, 0, 0], [1, 1, 0, 0, 0]])
  // An offer stays open until everyone else has turned it down.
  apply(g, 0, { t: 'offer', give: [1, 0, 0, 0, 0], get: [0, 1, 0, 0, 0] }, rng)
  apply(g, 1, { t: 'reply', yes: false }, rng)
  assert.ok(g.offer)
  apply(g, 2, { t: 'reply', yes: false }, rng)
  assert.equal(g.offer, null)
})

test('running out of time passes the turn on, and never plays for anyone who still has time', () => {
  const rng = seeded(5), g = newGame(['A', 'B', 'C'], DEFAULTS, rng)
  timeUp(g, () => false, rng)
  assert.equal(g.setup, 0)
  let discards = 0
  for (let i = 0; i < 400; i++) {
    const before = structuredClone(g)
    if (before.phase === 'discard' && before.owes.length > 1) {
      discards++
      timeUp(g, (s) => s === before.owes[0], rng)
      assert.deepEqual(g.owes, before.owes.slice(1))
    }
    timeUp(g, () => true, rng)
    assert.notEqual(stage(g), stage(before))
    if (g.phase === 'roll' && g.turnNo > 0) assert.equal(g.turn, (g.first + g.turnNo) % 3)
  }
  assert.ok(discards > 0)
})
