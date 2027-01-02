import { useEffect, useRef, useState } from 'preact/hooks'
import { CODE } from '../shared/messages.ts'
import type { FromClient, FromServer, RoomState } from '../shared/messages.ts'

const path = location.pathname.replace('/r/', '')
/** The game this page is for, or nothing on the start page. */
export const code = CODE.test(path) ? path : undefined

// Seats belong to a browser, so a refresh or a closed tab gets you back in.
// In local development they belong to a tab, so several tabs can play each other.
export const store = import.meta.env.DEV ? sessionStorage : localStorage

export function useRoom(code: string) {
  const [state, setState] = useState<RoomState>()
  const [online, setOnline] = useState(false)
  const [error, setError] = useState<{ text: string }>()
  const [closed, setClosed] = useState<string>()
  const socket = useRef<WebSocket>(undefined)

  useEffect(() => {
    let done = false, wait = 500
    let retry: ReturnType<typeof setTimeout>
    const connect = () => {
      const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/rooms/${code}`)
      socket.current = ws
      ws.onopen = () => {
        wait = 500
        setOnline(true)
        hello()
      }
      ws.onmessage = ({ data }) => {
        if (data === 'pong') return
        const m = JSON.parse(data) as FromServer
        if (m.t === 'state') setState(m)
        else if (m.t === 'token') { store.setItem(code, m.token); store.setItem('last', code) }
        else setError({ text: m.text })
      }
      ws.onclose = (e) => {
        setOnline(false)
        if (done) return
        if (e.code === 4004) {
          if (store.getItem('last') === code) store.removeItem('last')
          return setClosed(e.reason)
        }
        retry = setTimeout(connect, wait)
        wait = Math.min(wait * 2, 8000)
      }
    }
    const hello = () => socket.current!.send(JSON.stringify({ t: 'hello', token: store.getItem(code) } satisfies FromClient))
    // Another tab has just taken a seat here, so this tab shares it.
    const shared = (e: StorageEvent) => { if (e.key === code && socket.current?.readyState === WebSocket.OPEN) hello() }
    addEventListener('storage', shared)
    connect()
    const ping = setInterval(() => { if (socket.current?.readyState === WebSocket.OPEN) socket.current.send('ping') }, 30000)
    return () => { done = true; removeEventListener('storage', shared); clearTimeout(retry); clearInterval(ping); socket.current?.close() }
  }, [code])

  useEffect(() => {
    if (!error) return
    const t = setTimeout(() => setError(undefined), 3500)
    return () => clearTimeout(t)
  }, [error])

  const send = (m: FromClient) => {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(m))
    else setError({ text: 'Reconnecting. Try again in a moment.' })
  }
  return { state, online, error, closed, send }
}
