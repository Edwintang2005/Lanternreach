import { DurableObject } from 'cloudflare:workers'
import { MAPS } from '../shared/board.ts'
import { DEFAULTS, SUPPLY, RuleError, apply, idleMove, newGame, viewFor, waitingOn } from '../shared/engine.ts'
import type { Game, Settings } from '../shared/engine.ts'
import type { FromClient, FromServer } from '../shared/messages.ts'
import type { Env } from './index.ts'

interface State { seats: { name: string; token: string }[]; settings: Settings; game: Game | null }
interface Conn { host: boolean; token?: string }

const KEEP = 48 * 3600 * 1000
const rng = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32

/** One game room. It sleeps between messages, so everything lives in storage. */
export class Room extends DurableObject<Env> {
  private state?: State

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
    ctx.blockConcurrencyWhile(async () => { this.state = await ctx.storage.get<State>('state') })
  }

  async create() {
    await this.save({ seats: [], settings: DEFAULTS, game: null })
  }

  private async save(state: State) {
    this.state = state
    await this.ctx.storage.put('state', state)
    await this.ctx.storage.setAlarm(Date.now() + KEEP)
  }

  async alarm() {
    for (const ws of this.ctx.getWebSockets()) ws.close(4004, 'This game has expired')
    this.state = undefined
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
      const next = structuredClone(this.state)
      this.handle(next, ws, JSON.parse(raw) as FromClient)
      await this.save(next)
      this.broadcast()
    } catch (err) {
      if (!(err instanceof RuleError)) console.error(err)
      this.send(ws, { t: 'error', text: err instanceof RuleError ? err.message : 'That didn’t work' })
    }
  }

  webSocketClose(ws: WebSocket) {
    this.broadcast(ws)
  }

  private handle(state: State, ws: WebSocket, m: FromClient) {
    const conn = ws.deserializeAttachment() as Conn
    const seat = state.seats.findIndex((s) => s.token === conn.token)
    const hostOnly = () => { if (!conn.host) throw new RuleError('Only the host can do that') }
    switch (m.t) {
      case 'hello':
        if (state.seats.some((s) => s.token === m.token)) ws.serializeAttachment({ ...conn, token: m.token })
        return
      case 'join': {
        if (seat >= 0) return
        if (state.game) throw new RuleError('This game has already started')
        if (state.seats.length >= MAPS[state.settings.map].seats) throw new RuleError('This game is full')
        const name = String(m.name).trim().slice(0, 16)
        if (!name) throw new RuleError('Enter a name')
        if (state.seats.some((s) => s.name.toLowerCase() === name.toLowerCase())) throw new RuleError('Someone already has that name')
        const token = crypto.randomUUID()
        state.seats.push({ name, token })
        ws.serializeAttachment({ ...conn, token })
        return this.send(ws, { t: 'token', token })
      }
      case 'remove':
        hostOnly()
        if (state.game) throw new RuleError('The game has already started')
        state.seats.splice(m.seat, 1)
        return
      case 'start':
        hostOnly()
        if (state.game && state.game.phase !== 'over') throw new RuleError('The game has already started')
        if (state.seats.length < 2) throw new RuleError('You need at least two players')
        state.game = newGame(state.seats.map((s) => s.name), state.settings, rng)
        return
      case 'settings': {
        hostOnly()
        const { map, supply } = m.settings
        if (!Object.hasOwn(MAPS, map)) throw new RuleError('Choose a map')
        if (state.seats.length > MAPS[map].seats) throw new RuleError(`${MAPS[map].name} has room for ${MAPS[map].seats} players`)
        if (!Number.isInteger(supply) || supply < SUPPLY.min || supply > SUPPLY.max) throw new RuleError(`The bank can hold ${SUPPLY.min} to ${SUPPLY.max} of each resource`)
        state.settings = { map, supply }
        return
      }
      case 'cover': {
        hostOnly()
        const away = state.game && waitingOn(state.game).find((s) => !this.online(state.seats[s].token))
        if (!state.game || away == null) throw new RuleError('Nobody who is away is holding things up')
        return apply(state.game, away, idleMove(state.game, away, rng), rng)
      }
      case 'act':
        if (!state.game || seat < 0) throw new RuleError('You aren’t in this game')
        return apply(state.game, seat, m.action, rng)
    }
  }

  private online(token: string, except?: WebSocket) {
    return this.ctx.getWebSockets().some((ws) => ws !== except && (ws.deserializeAttachment() as Conn).token === token)
  }

  private broadcast(closing?: WebSocket) {
    if (!this.state) return
    const { seats, settings, game } = this.state
    const list = seats.map((s) => ({ name: s.name, online: this.online(s.token, closing) }))
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === closing) continue
      const { host, token } = ws.deserializeAttachment() as Conn
      const you = seats.findIndex((s) => s.token === token)
      this.send(ws, { t: 'state', you, host, seats: list, settings, started: !!game, game: game && you >= 0 ? viewFor(game, you) : null })
    }
  }

  private send(ws: WebSocket, m: FromServer) {
    try { ws.send(JSON.stringify(m)) } catch { /* the socket is closing */ }
  }
}
