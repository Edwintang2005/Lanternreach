import type { Action, Settings, View } from './engine.ts'

export type FromClient =
  | { t: 'hello'; token: string | null }
  | { t: 'join'; name: string }
  | { t: 'remove'; seat: number }
  | { t: 'start' }
  | { t: 'settings'; settings: Settings }
  | { t: 'cover' }
  | { t: 'act'; action: Action }

export interface RoomState {
  t: 'state'
  you: number
  host: boolean
  seats: { name: string; online: boolean }[]
  started: boolean
  settings: Settings // for the next game
  game: View | null
}
export type FromServer = RoomState | { t: 'token'; token: string } | { t: 'error'; text: string }
