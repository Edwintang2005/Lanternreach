import '@fontsource/caprasimo'
import '@fontsource-variable/figtree'
import './style.css'
import { render } from 'preact'
import type { ComponentChildren } from 'preact'
import { useEffect, useMemo, useState } from 'preact/hooks'
import { MAPS } from '../shared/board.ts'
import { list, makeMap } from '../shared/engine.ts'
import { COLOURS } from '../shared/messages.ts'
import type { Layout } from '../shared/engine.ts'
import type { FromClient, RoomState } from '../shared/messages.ts'
import { Board, Sky } from './board.tsx'
import { ColourPicker, GameSettings, HostControls } from './settings.tsx'
import { Help } from './help.tsx'
import { Table } from './table.tsx'
import { store, useRoom } from './net.ts'

/** A quiet map behind the landing page. The lobby gives its `layout`, which is then shown whole. */
function Backdrop({ layout }: { layout?: Layout }) {
  const deal = JSON.stringify(layout)
  const scene = useMemo(() => {
    if (layout) return { ...layout, robber: -1, edges: [], verts: [] }
    const { HEXES, VERTS } = MAPS.reach
    const at = (h: number, i: number) => HEXES[h].verts[i]
    const lit = new Map([[at(3, 0), 0], [at(8, 2), 1], [at(14, 4), 2], [at(16, 1), 3]])
    return { ...makeMap('reach', Math.random), robber: -1, edges: [], verts: VERTS.map((_, v) => (lit.has(v) ? { seat: lit.get(v)!, lit: (v % 2 ? 1 : 2) as 1 | 2 } : null)) }
  }, [deal])
  return <div class={`backdrop ${layout ? 'whole' : ''}`} inert><Board key={deal} game={scene} colours={COLOURS.map(([, c]) => c)} /></div>
}

function Home() {
  const [host, setHost] = useState<boolean>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const last = store.getItem('last')
  useEffect(() => { fetch('/api/host').then((r) => r.json()).then((yes: boolean) => setHost(yes), () => setHost(false)) }, [])

  const post = async (path: string, body?: string) => {
    setBusy(true)
    setError('')
    const res = await fetch(path, { method: 'POST', body }).catch(() => null)
    setBusy(false)
    if (res?.ok) return res
    setError(res ? await res.text() : 'Can’t reach the server')
    if (res?.status === 403) setHost(false)
  }
  const signIn = async (e: SubmitEvent) => {
    e.preventDefault()
    if (await post('/api/login', String(new FormData(e.target as HTMLFormElement).get('passcode')))) setHost(true)
  }
  const start = async () => {
    const res = await post('/api/rooms')
    if (!res) return
    const { code, token } = await res.json() as { code: string; token: string }
    store.setItem(code, token) // this browser is the game's host
    location.href = `/r/${code}`
  }
  return (
    <main class="gate">
      <Backdrop />
      <section class="paper hero">
        <h1>Lanternreach</h1>
        <p>Settle the floating isles, string roads through the cloud and race your friends to victory.</p>
        {last && <a class="go" href={`/r/${last}`}>Return to your game</a>}
        {host && <button class={last ? 'plain' : 'go'} disabled={busy} onClick={start}>Start a {last && 'new '}game</button>}
        {host === false && <>
          <p class="quiet">Joining friends? Open the invite link your host sent you.</p>
          <form onSubmit={signIn}>
            <label>Host passcode<input name="passcode" type="password" autocomplete="current-password" required /></label>
            <button class="go" disabled={busy}>Sign in</button>
          </form>
        </>}
        {error && <p class="bad" role="alert">{error}</p>}
      </section>
    </main>
  )
}

function Lobby({ state, send }: { state: RoomState; send: (m: FromClient) => void }) {
  const [copied, setCopied] = useState<boolean>()
  const [help, setHelp] = useState(false)
  const { you, host, seats, started } = state
  const room = MAPS[state.settings.map].seats
  const unready = seats.filter((s) => !s.ready)
  const join = (e: SubmitEvent) => {
    e.preventDefault()
    send({ t: 'join', name: String(new FormData(e.target as HTMLFormElement).get('name')) })
  }
  const copy = async () => {
    setCopied(await navigator.clipboard.writeText(location.href).then(() => true, () => false))
  }
  if (started) return <Notice text={host ? 'This game has already started.' : 'This game has already started. Ask your host for the next one.'}>{host && <HostControls playing send={send} />}</Notice>
  return (
    <main class="gate">
      <Backdrop layout={state.layout} />
      <section class="paper hero">
        <h1>Lanternreach</h1>
        <p>Build roads, towns and lighthouses. First to {state.settings.goal} victory points wins. <button class="link" onClick={() => setHelp(true)}>How to play</button></p>
        <ul class="seats">
          {Array.from({ length: room }, (_, i) => seats[i]
            ? <li style={{ '--c': COLOURS[seats[i].colour][1] }}><i />{seats[i].name}{i === you && ' (you)'}{seats[i].host && ' · host'}<small class={seats[i].ready ? 'yes' : ''}>{!seats[i].online ? 'Away' : seats[i].ready ? 'Ready' : 'Not ready'}</small>
                {(host || i === you) && <button class="link" onClick={() => send({ t: 'remove', name: seats[i].name })}>{i === you ? 'Leave' : 'Remove'}</button>}</li>
            : <li class="empty"><i />Open seat</li>)}
        </ul>
        {host && <button class="plain" onClick={copy}>{copied ? 'Invite link copied' : 'Copy invite link'}</button>}
        {copied === false && <label>Copy this link and send it to your friends<input readOnly value={location.href} onFocus={(e) => e.currentTarget.select()} /></label>}
        {you < 0 && seats.length < room && <form onSubmit={join}><label>Your name<input name="name" maxLength={16} autocomplete="nickname" required /></label><button class="go">Join</button></form>}
        {you >= 0 && <>
          <ColourPicker seats={seats} you={you} send={send} />
          <button class={seats[you].ready ? 'plain' : 'go'} aria-pressed={seats[you].ready} onClick={() => send({ t: 'ready', ready: !seats[you].ready })}>{seats[you].ready ? 'Wait, I’m not ready' : 'I’m ready'}</button>
        </>}
        {you < 0 && seats.length >= room && <p class="quiet">Every seat is taken. {host ? 'You can still start the game, or remove someone to play yourself.' : 'Ask your host for a bigger map or the next game.'}</p>}
        {host && <button class="go" disabled={seats.length < 2 || unready.length > 0} onClick={() => send({ t: 'start' })}>{seats.length < 2 ? 'Waiting for another player' : unready.length ? `Waiting for ${unready.length > 2 ? `${unready.length} players` : list(unready.map((s) => s.name))} to be ready` : `Start with ${seats.length} players`}</button>}
        {!host && you >= 0 && <p class="quiet">You’re in. Your host can start once everyone is ready.</p>}
        {(host || you >= 0) && <GameSettings value={state.settings} players={seats.length} set={host ? (settings) => send({ t: 'settings', settings }) : undefined} />}
        {host && <HostControls playing={false} send={send} />}
      </section>
      {help && <Help rule={state.settings} close={() => setHelp(false)} />}
    </main>
  )
}

const Notice = ({ text, children }: { text: string; children?: ComponentChildren }) => (
  <main class="gate"><Backdrop /><section class="paper hero"><h1>Lanternreach</h1><p>{text}</p>{children}</section></main>
)

function Game({ code }: { code: string }) {
  const { state, online, error, closed, send } = useRoom(code)
  if (closed) return <Notice text={closed}><button class="go" onClick={() => { location.href = '/' }}>Go to the start page</button></Notice>
  if (!state) return <Notice text="Finding your game…" />
  return (
    <>
      {state.game ? <Table state={state} game={state.game} send={send} /> : <Lobby state={state} send={send} />}
      {!online && <p class="toast">Connection lost. Reconnecting…</p>}
      {online && error && <p class="toast" role="alert">{error.text}</p>}
    </>
  )
}

const code = location.pathname.match(/^\/r\/([0-9a-f]{24})$/)?.[1]
render(<><Sky />{code ? <Game code={code} /> : <Home />}</>, document.getElementById('app')!)
