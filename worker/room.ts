import { DurableObject } from 'cloudflare:workers'
import { MAPS } from '../shared/board.ts'
import { DEFAULTS, SUPPLY, TIMERS, RuleError, apply, newGame, stage, timeUp, viewFor, waitingOn } from '../shared/engine.ts'
import type { Game, Settings } from '../shared/engine.ts'
import { COLOURS } from '../shared/messages.ts'
import type { FromClient, FromServer } from '../shared/messages.ts'
import type { Env } from './index.ts'

interface State {
  seats: { name: string; token: string; colour: number; ready: boolean }[]
  settings: Settings
  game: Game | null
  clock: { stage: string; limit: number; ends: number } | null
}
interface Conn { host: boolean; token?: string }

const KEEP = 48 * 3600 * 1000
const AWAY = 120 // seconds the game waits for someone who has lost connection, when there is no turn timer
const rng = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32

/** One game room. It sleeps between messages, so everything lives in storage. */
export class Room extends DurableObject<Env> {
  private state?: State

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
    ctx.blockConcurrencyWhile(async () => {
      this.state = await ctx.storage.get<State>('state')
      // Rooms saved before colours, ready-up and timers existed. They expire after 48 hours, so this can go soon after it's live.
      this.state?.seats.forEach((s, i) => { s.colour ??= i; s.ready ??= false })
      if (this.state) { this.state.settings.timer ??= 0; this.state.clock ??= null }
    })
  }

  async create() {
    await this.save({ seats: [], settings: DEFAULTS, game: null, clock: null })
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
    const limit = !waiting.length || !here.includes(true) ? 0 : settings.timer || (waiting.every((s) => here[s]) ? 0 : AWAY)
    if (!limit) state.clock = null
    else if (clock?.stage !== stage(game!) || clock.limit !== limit) state.clock = { stage: stage(game!), limit, ends: Date.now() + limit * 1000 }
  }

  /** Rings when the turn clock runs out or, with no clock running, when the room has been quiet for too long. */
  async alarm() {
    if (this.state?.clock) {
      const next = structuredClone(this.state)
      this.wind(next)
      if (next.clock && Date.now() >= next.clock.ends) {
        timeUp(next.game!, (s) => next.settings.timer > 0 || !this.online(next.seats[s].token), rng)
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

  async fetch(req: Request) {
    const { 0: client, 1: server } = new WebSocketPair()
    if (!this.state) {
      server.accept()
      server.close(4004, 'This invite link isn’t valid any more')
      return new Response(null, { status: 101, webSocket: client })
    }
    this.ctx.acceptWebSocket(server)
    server.serializeAttachment({ host: req.headers.get('X-Host') === 'true' } satisfies Conn)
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
    const hostOnly = () => { if (!conn.host) throw new RuleError('Only the host can do that') }
    const lobbyOnly = () => { if (state.game) throw new RuleError('This game has already started') }
    const seated = () => { if (seat < 0) throw new RuleError('You aren’t in this game') }
    switch (m.t) {
      case 'hello':
        if (state.seats.some((s) => s.token === m.token)) ws.serializeAttachment({ ...conn, token: m.token })
        return
      case 'join': {
        if (seat >= 0) return
        lobbyOnly()
        if (state.seats.length >= MAPS[state.settings.map].seats) throw new RuleError('This game is full')
        const name = String(m.name).trim().slice(0, 16)
        if (!name) throw new RuleError('Enter a name')
        if (state.seats.some((s) => s.name.toLowerCase() === name.toLowerCase())) throw new RuleError('Someone already has that name')
        const token = crypto.randomUUID()
        state.seats.push({ name, token, ready: false, colour: COLOURS.findIndex((_, c) => state.seats.every((s) => s.colour !== c)) })
        ws.serializeAttachment({ ...conn, token })
        return this.send(ws, { t: 'token', token })
      }
      case 'remove':
        hostOnly()
        lobbyOnly()
        state.seats.splice(m.seat, 1)
        return
      case 'colour':
        seated()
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
        state.game = newGame(state.seats.map((s) => s.name), state.settings, rng)
        return
      case 'lobby':
        hostOnly()
        if (!state.game) throw new RuleError('The game hasn’t started')
        if (state.game.phase !== 'over') for (const other of this.ctx.getWebSockets()) if (other !== ws) this.send(other, { t: 'error', text: 'The host ended the game' })
        state.game = null
        for (const s of state.seats) s.ready = false
        return
      case 'close':
        return hostOnly()
      case 'settings': {
        hostOnly()
        lobbyOnly()
        const { map, supply, timer } = m.settings
        if (!Object.hasOwn(MAPS, map)) throw new RuleError('Choose a map')
        if (state.seats.length > MAPS[map].seats) throw new RuleError(`${MAPS[map].name} has room for ${MAPS[map].seats} players`)
        if (!Number.isInteger(supply) || supply < SUPPLY.min || supply > SUPPLY.max) throw new RuleError(`The bank can hold ${SUPPLY.min} to ${SUPPLY.max} of each resource`)
        if (!TIMERS.includes(timer)) throw new RuleError('Choose a turn timer')
        state.settings = { map, supply, timer }
        for (const s of state.seats) s.ready = false // they agreed to something else
        return
      }
      case 'act':
        seated()
        if (!state.game) throw new RuleError('The game hasn’t started')
        return apply(state.game, seat, m.action, rng)
    }
  }

  private online(token: string, except?: WebSocket) {
    return this.ctx.getWebSockets().some((ws) => ws !== except && (ws.deserializeAttachment() as Conn).token === token)
  }

  private broadcast(closing?: WebSocket) {
    if (!this.state) return
    const { seats, settings, game, clock } = this.state
    const list = seats.map((s) => {
      const online = this.online(s.token, closing)
      return { name: s.name, online, colour: s.colour, ready: s.ready && online }
    })
    const left = clock && Math.max(0, clock.ends - Date.now())
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === closing) continue
      const { host, token } = ws.deserializeAttachment() as Conn
      const you = seats.findIndex((s) => s.token === token)
      this.send(ws, { t: 'state', you, host, seats: list, settings, left, started: !!game, game: game && you >= 0 ? viewFor(game, you) : null })
    }
  }

  private send(ws: WebSocket, m: FromServer) {
    try { ws.send(JSON.stringify(m)) } catch { /* the socket is closing */ }
  }
}
