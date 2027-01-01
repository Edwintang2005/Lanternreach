import { RES } from '../shared/engine.ts'

/** Two-tone resource marks on a 24 grid: a body, then a highlight. */
const ART = [
  ['M5 3h13c5 0 5 8.5 0 8.5H5zM6 12.5h13c5 0 5 8.5 0 8.5H6z', 'M5 3c-4 0-4 8.5 0 8.5S9 3 5 3zM6 12.5c-4 0-4 8.5 0 8.5s4-8.5 0-8.5z', '#9a5a2e', '#f6cf94'],
  ['M12 8C11 4.5 7.5 2.8 2.5 3c0 5 2.2 7.8 6.3 8.6C5.8 12.5 4.8 14.7 5 18c3.2.8 5.8-.8 7-3.8 1.2 3 3.8 4.6 7 3.8.2-3.3-.8-5.5-3.8-6.4 4.1-.8 6.3-3.6 6.3-8.6-5-.2-8.5 1.5-9.5 5z', 'M11.3 7.5h1.4l.5 9-1.2 3.5-1.2-3.5z', '#e56aa6', '#fff0f7'],
  ['M7 2.5l4.3 2.5v5L7 12.5 2.7 10V5zM17 2.5l4.3 2.5v5L17 12.5 12.7 10V5zM12 11.3l4.3 2.5v5L12 21.3l-4.3-2.5v-5z', 'M7 5l2 1.2v2.6L7 10zM17 5l2 1.2v2.6L17 10zM12 13.8l2 1.2v2.6l-2 1.2z', '#e0a10c', '#fff0ae'],
  ['M8 5h8l2.3 5H5.7zM5 11.5h14L22.5 20h-21z', 'M9 6.3h5l.6 1.4H8.5zM6 13h7l.5 2H5.2z', '#c9532f', '#ffc9a8'],
  ['M12 1l5.5 8L12 23 6.5 9z', 'M12 1v22L6.5 9z', '#3f8fe0', '#bdeaff'],
]

export const Mark = ({ res }: { res: number }) => (
  <>
    <path d={ART[res][0]} fill={ART[res][2]} />
    <path d={ART[res][1]} fill={ART[res][3]} />
  </>
)

export const Icon = ({ res, label = true }: { res: number; label?: boolean }) => (
  <svg class="icon" viewBox="0 0 24 24" role={label ? 'img' : undefined} aria-label={label ? RES[res] : undefined} aria-hidden={!label}>
    <Mark res={res} />
  </svg>
)
