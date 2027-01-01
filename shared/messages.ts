import type { Action, Settings, Layout, View } from './engine.ts'

/** Piece colours. The first six go to new players, and all stay apart for people with red-green colour blindness too. */
export const COLOURS = [
  ['Red', '#f4523f'], ['Blue', '#2387f0'], ['Green', '#1f6b34'], ['Purple', '#7c3fe0'],
  ['Magenta', '#c43a96'], ['Teal', '#12b0b0'], ['Gold', '#d99400'], ['Slate', '#5b6478'],
] as const

export type FromClient =
  | { t: 'hello'; token: string | null }
  | { t: 'join'; name: string }
  | { t: 'remove'; name: string } // the host can remove anyone, and players can remove themselves
  | { t: 'start' }
  | { t: 'settings'; settings: Settings }
  | { t: 'colour'; colour: number }
  | { t: 'ready'; ready: boolean }
  | { t: 'lobby' } // ends the game and takes everyone back to get ready for another
  | { t: 'close' } // deletes the room
  | { t: 'act'; action: Action }

export interface RoomState {
  t: 'state'
  you: number
  host: boolean
  seats: { name: string; online: boolean; colour: number; ready: boolean; host: boolean }[]
  started: boolean
  settings: Settings
  left: number | null // milliseconds until the turn clock runs out
  game: View | null
  layout: Layout // the board everyone plays on once the game starts
}
export type FromServer = RoomState | { t: 'token'; token: string } | { t: 'error'; text: string }
