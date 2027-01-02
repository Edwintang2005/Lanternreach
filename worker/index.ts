import { CODE } from '../shared/messages.ts'
import type { Room } from './room.ts'
export { Room } from './room.ts'

export interface Env {
  ROOMS: DurableObjectNamespace<Room>
  LOGIN_LIMIT: RateLimit
  HOST_PASSCODE: string
}

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // for game codes, without the ones that look alike
const WEEK = 7 * 24 * 3600
const text = new TextEncoder()
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((n) => n.toString(16).padStart(2, '0')).join('')
const unhex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (p) => parseInt(p, 16))

// Sessions are signed with the passcode, so changing it signs every host out.
const key = (env: Env) =>
  crypto.subtle.importKey('raw', text.encode(env.HOST_PASSCODE), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])

async function isHost(req: Request, env: Env) {
  const [, until, sig] = req.headers.get('Cookie')?.match(/(?:^|; )host=(\d+)\.([0-9a-f]{64})(?:;|$)/) ?? []
  if (!env.HOST_PASSCODE || !sig || Number(until) < Date.now() / 1000) return false
  return crypto.subtle.verify('HMAC', await key(env), unhex(sig), text.encode(until))
}

async function login(req: Request, env: Env) {
  if (!env.HOST_PASSCODE) return new Response('No host passcode has been set', { status: 503 })
  const { success } = await env.LOGIN_LIMIT.limit({ key: req.headers.get('CF-Connecting-IP') ?? 'local' })
  if (!success) return new Response('Too many attempts. Wait a minute and try again.', { status: 429 })
  const digest = (s: string) => crypto.subtle.digest('SHA-256', text.encode(s))
  const given = (await req.text()).slice(0, 200)
  if (!crypto.subtle.timingSafeEqual(await digest(given), await digest(env.HOST_PASSCODE)))
    return new Response('That passcode isn’t right', { status: 401 })
  const until = String(Math.floor(Date.now() / 1000) + WEEK)
  const sig = hex(await crypto.subtle.sign('HMAC', await key(env), text.encode(until)))
  const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : ''
  return new Response(null, {
    status: 204,
    headers: { 'Set-Cookie': `host=${until}.${sig}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=${WEEK}${secure}` },
  })
}

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url)
    const route = `${req.method} ${pathname}`
    if (route === 'POST /api/login') return login(req, env)
    if (route === 'GET /api/host') return Response.json(await isHost(req, env))
    if (route === 'POST /api/rooms') {
      if (!(await isHost(req, env))) return new Response('Only the host can start a game', { status: 403 })
      const code = Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => LETTERS[n % 32]).join('')
      return Response.json({ code, token: await env.ROOMS.getByName(code).create() })
    }
    const code = pathname.match(/^\/api\/rooms\/(\w+)$/)?.[1]
    if (code && CODE.test(code) && req.headers.get('Upgrade') === 'websocket') return env.ROOMS.getByName(code).fetch(req)
    return new Response('Not found', { status: 404 })
  },
} satisfies ExportedHandler<Env>
