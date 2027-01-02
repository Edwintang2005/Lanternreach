import { DurableObject } from 'cloudflare:workers'
import { MAPS } from '../shared/board.ts'
import { DEFAULTS, GOALS, LOSS, SAFE, SUPPLY, TIMERS, RuleError, apply, makeMap, newGame, stage, timeUp, viewFor, waitingOn } from '../shared/engine.ts'
import type { Game, Layout, Settings } from '../shared/engine.ts'
import { COLOURS } from '../shared/messages.ts'
import type { FromClient, FromServer } from '../shared/messages.ts'
import type { Env } from './index.ts'

interface State {
  host: string // the token of whoever created the room, which is also their seat's token if they play
  seats: { name: string; token: string; colour: number; ready: boolean; lapsed?: boolean }[] // lapsed: disconnected, and already waited for once
  settings: Settings
  layout: Layout
  game: Game | null
  clock: { stage: string; limit: number; ends: number } | null
}
interface Conn { token?: string }

const KEEP = 48 * 3600 * 1000
const AWAY = 120 // seconds the game waits for someone who has lost connection, when there is no turn timer
const LAPSED = 3 // seconds for each later step, until they come back
const rng = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32

/** One game room. It sleeps between messages, so everything lives in storage. */
export class Room extends DurableObject<Env> {
  private state?: State

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
    ctx.blockConcurrencyWhile(async () => {
      this.state = await ctx.storage.get<State>('state')
      // Games saved by earlier versions. They expire after 48 hours, so this can go soon after it's live.
      if (this.state?.game && !('goal' in this.state.game)) {
        const names = {
          storm: 'robber', toll: 'discard', stormcaller: 'knight', calls: 'knights', breaker: 'army', guard: 'knight', guards: 'knights', watch: 'army',
          tailwind: 'roads', windfall: 'plenty', festival: 'monopoly', keepsake: 'point', omens: 'devs', span: 'longest',
        }
        const game = JSON.parse(Object.entries(names).reduce((text, [was, now]) => text.replaceAll(`"${was}"`, `"${now}"`), JSON.stringify(this.state.game))) as Game
        this.state.game = { ...game, safe: game.safe ?? DEFAULTS.safe, loss: game.loss ?? DEFAULTS.loss, goal: DEFAULTS.goal }
      }
      this.state?.seats.forEach((s, i) => { s.colour ??= i; s.ready ??= false })
      if (this.state) this.state.host ??= this.state.seats[0]?.token ?? crypto.randomUUID() // the host is nearly always first to sit down
      if (this.state) { this.state.settings = { ...DEFAULTS, ...this.state.settings }; this.state.clock ??= null; this.state.layout ??= makeMap(this.state.settings.map, rng) }
    })
  }

  async create() {
    const host = crypto.randomUUID()
    await this.save({ host, seats: [], settings: DEFAULTS, layout: makeMap(DEFAULTS.map, rng), game: null, clock: null })
    return host
  }

  private async save(state: State) {
    this.state = state
    await this.ctx.storage.put('state', state)
    await this.ctx.storage.setAlarm(state.clock?.ends ?? Date.now() + KEEP)
  }

  /** Starts, keeps or stops the turn clock. It only runs while someone is here to play. */
  private wind(state: State, closing?: WebSocket) {
    const { seats, game, clock, settings } = state
    const here = seats.map((s) => this.online(s.token, closing))
    const waiting = game ? waitingOn(game) : []
    const limit = !waiting.length || !here.includes(true) ? 0 : waiting.every((s) => seats[s].lapsed && !here[s]) ? LAPSED : settings.timer || (waiting.every((s) => here[s]) ? 0 : AWAY)
    if (!limit) state.clock = null
    else if (clock?.stage !== stage(game!) || clock.limit !== limit) state.clock = { stage: stage(game!), limit, ends: Date.now() + limit * 1000 }
  }

  /** Rings when the turn clock runs out or, with no clock running, when the room has been quiet for too long. */
  async alarm() {
    if (this.state?.clock) {
      const next = structuredClone(this.state)
      this.wind(next)
      if (next.clock && Date.now() >= next.clock.ends) {
        const waited = waitingOn(next.game!).map((s) => next.seats[s])
        timeUp(next.game!, (s) => next.settings.timer > 0 || !this.online(next.seats[s].token), rng)
        for (const s of next.seats) if (waited.includes(s) && !this.online(s.token)) s.lapsed = true
        this.wind(next)
      }
      await this.save(next)
      return this.broadcast()
    }
    await this.close('This game has expired')
  }

  private async close(reason: string) {
    this.state = undefined
    for (const ws of this.ctx.getWebSockets()) ws.close(4004, reason)
    await this.ctx.storage.deleteAll()
  }

  async fetch() {
    const { 0: client, 1: server } = new WebSocketPair()
    if (!this.state) {
      server.accept()
      server.close(4004, 'There’s no game with this link or code. It may have ended.')
      return new Response(null, { status: 101, webSocket: client })
    }
    this.ctx.acceptWebSocket(server)
    server.serializeAttachment({} satisfies Conn)
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (!this.state || typeof raw !== 'string' || raw.length > 2000) return
    try {
      // Work on a copy, so a rejected move leaves the real game untouched.
      const next = structuredClone(this.state), message = JSON.parse(raw) as FromClient
      this.handle(next, ws, message)
      if (message.t === 'close') return await this.close('The host closed this game')
      this.wind(next)
      await this.save(next)
      this.broadcast()
    } catch (err) {
      if (!(err instanceof RuleError)) console.error(err)
      this.send(ws, { t: 'error', text: err instanceof RuleError ? err.message : 'That didn’t work' })
    }
  }

  async webSocketClose(ws: WebSocket) {
    if (!this.state) return
    const next = structuredClone(this.state)
    this.wind(next, ws)
    await this.save(next)
    this.broadcast(ws)
  }

  private handle(state: State, ws: WebSocket, m: FromClient) {
    const conn = ws.deserializeAttachment() as Conn
    const seat = state.seats.findIndex((s) => s.token === conn.token)
    const host = conn.token === state.host
    const hostOnly = () => { if (!host) throw new RuleError('Only the host can do that') }
    const lobbyOnly = () => { if (state.game) throw new RuleError('This game has already started') }
    const seated = () => { if (seat < 0) throw new RuleError('You aren’t in this game') }
    switch (m.t) {
      case 'hello':
        if (m.token === state.host) ws.serializeAttachment({ token: m.token } satisfies Conn)
        for (const s of state.seats) if (s.token === m.token) {
          ws.serializeAttachment({ token: m.token } satisfies Conn)
          s.lapsed = false
        }
        return
      case 'join': {
        if (seat >= 0) return
        lobbyOnly()
        if (state.seats.length >= MAPS[state.settings.map].seats) throw new RuleError('This game is full')
        const name = [...String(m.name).replace(/[\p{C}\u115f\u1160\u3164\uffa0]/gu, '').trim()].slice(0, 16).join('') // no invisible characters
        if (!name) throw new RuleError('Enter a name')
        if (state.seats.some((s) => s.name.toLowerCase() === name.toLowerCase())) throw new RuleError('Someone already has that name')
        const token = host ? state.host : crypto.randomUUID()
        state.seats.push({ name, token, ready: false, colour: COLOURS.findIndex((_, c) => state.seats.every((s) => s.colour !== c)) })
        ws.serializeAttachment({ token } satisfies Conn)
        return this.send(ws, { t: 'token', token })
      }
      case 'remove': {
        const at = state.seats.findIndex((s) => s.name === m.name)
        if (at !== seat) hostOnly()
        lobbyOnly()
        if (at < 0) return
        if (at !== seat) this.tell('The host removed you from this game', state.seats[at].token)
        state.seats.splice(at, 1)
        return
      }
      case 'colour':
        seated()
        lobbyOnly()
        if (!COLOURS.some((_, c) => c === m.colour)) throw new RuleError('Choose a colour')
        if (state.seats.some((s, i) => i !== seat && s.colour === m.colour)) throw new RuleError('Someone already has that colour')
        state.seats[seat].colour = m.colour
        return
      case 'ready':
        seated()
        lobbyOnly()
        state.seats[seat].ready = !!m.ready
        return
      case 'start':
        hostOnly()
        lobbyOnly()
        if (state.seats.length < 2) throw new RuleError('You need at least two players')
        if (!state.seats.every((s) => s.ready && this.online(s.token))) throw new RuleError('Everyone has to be ready first')
        state.game = newGame(state.seats.map((s) => s.name), state.settings, rng, state.layout)
        return
      case 'lobby':
        hostOnly()
        if (!state.game) throw new RuleError('The game hasn’t started')
        if (state.game.phase !== 'over') for (const s of state.seats) if (s.token !== conn.token) this.tell('The host ended the game', s.token)
        state.game = null
        state.layout = makeMap(state.settings.map, rng)
        for (const s of state.seats) s.ready = false
        return
      case 'close':
        return hostOnly()
      case 'settings': {
        hostOnly()
        const { map, supply, timer, safe, loss, goal, fair } = m.settings
        if (!Object.hasOwn(MAPS, map)) throw new RuleError('Choose a map')
        if (state.seats.length > MAPS[map].seats) throw new RuleError(`${MAPS[map].name} has room for ${MAPS[map].seats} players`)
        if (!Number.isInteger(supply) || supply < SUPPLY.min || supply > SUPPLY.max) throw new RuleError(`The bank can hold ${SUPPLY.min} to ${SUPPLY.max} of each resource`)
        if (!TIMERS.includes(timer)) throw new RuleError('Choose a turn timer')
        if (!SAFE.includes(safe) || !LOSS.includes(loss)) throw new RuleError('Choose what a 7 costs')
        if (!GOALS.includes(goal)) throw new RuleError('Choose how many victory points win')
        if (typeof fair !== 'boolean') throw new RuleError('Choose the dice')
        if (state.game) { // only the timer can change during a game
          if ((['map', 'supply', 'safe', 'loss', 'goal', 'fair'] as const).some((k) => m.settings[k] !== state.settings[k])) lobbyOnly()
          state.settings.timer = timer
          return
        }
        if (map !== state.settings.map) state.layout = makeMap(map, rng)
        state.settings = { map, supply, timer, safe, loss, goal, fair }
        for (const s of state.seats) {
          if (s.ready && s.token !== conn.token) this.tell('The host changed the settings. Check them and choose I’m ready again.', s.token)
          s.ready = false
        }
        return
      }
      case 'act':
        seated()
        if (!state.game) throw new RuleError('The game hasn’t started')
        return apply(state.game, seat, m.action, rng)
    }
  }

  private tell(text: string, token: string) {
    for (const ws of this.ctx.getWebSockets()) if ((ws.deserializeAttachment() as Conn).token === token) this.send(ws, { t: 'error', text })
  }

  private online(token: string, except?: WebSocket) {
    return this.ctx.getWebSockets().some((ws) => ws !== except && (ws.deserializeAttachment() as Conn).token === token)
  }

  private broadcast(closing?: WebSocket) {
    if (!this.state) return
    const { host, seats, settings, layout, game, clock } = this.state
    const list = seats.map((s) => {
      const online = this.online(s.token, closing)
      return { name: s.name, online, colour: s.colour, ready: s.ready && online, host: s.token === host }
    })
    const left = clock && Math.max(0, clock.ends - Date.now())
    const here = this.ctx.getWebSockets().filter((ws) => ws !== closing)
    const watching = here.filter((ws) => !seats.some((s) => s.token === (ws.deserializeAttachment() as Conn).token)).length
    for (const ws of here) {
      const { token } = ws.deserializeAttachment() as Conn
      const you = seats.findIndex((s) => s.token === token)
      this.send(ws, { t: 'state', you, host: token === host, seats: list, settings, layout, left, watching, game: game && viewFor(game, you) })
    }
  }

  private send(ws: WebSocket, m: FromServer) {
    try { ws.send(JSON.stringify(m)) } catch { /* the socket is closing */ }
  }
}
