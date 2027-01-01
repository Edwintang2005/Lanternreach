import { useState } from 'preact/hooks'
import type { View } from '../shared/engine.ts'

/** Where each player's light came from, biggest pieces first. */
function tally(g: View, seat: number) {
  const built = (lit: number) => g.verts.filter((b) => b?.seat === seat && b.lit === lit).length
  const keepsakes = g.players[seat].omens?.filter((o) => o.type === 'keepsake').length ?? 0
  const line = (n: number, one: string) => (n ? [`${n} ${one}${n > 1 ? 's' : ''}`] : [])
  return [
    ...line(built(2), 'lighthouse'), ...line(built(1), 'town'), ...line(keepsakes, 'keepsake'),
    ...(g.span?.seat === seat ? ['Long Span'] : []), ...(g.breaker === seat ? ['Stormbreaker'] : []),
  ].join(', ')
}

const LANTERNS = Array.from({ length: 34 }, (_, i) => ({
  left: `${(i * 61) % 100}%`, '--size': `${22 + ((i * 17) % 38)}px`, '--sway': `${((i * 29) % 80) - 40}px`,
  animationDuration: `${8 + ((i * 7) % 8)}s`, animationDelay: `${0.8 + ((i * 13) % 70) / 10}s`,
}))

export function Victory({ g, me, colours, again }: { g: View; me: number; colours: string[]; again?: () => void }) {
  const [open, setOpen] = useState(true)
  const winner = g.players[g.turn]
  if (!open) return <button class="go reopen" onClick={() => setOpen(true)}>Show results</button>
  return (
    <div class="victory" style={{ '--c': colours[g.turn] }} role="dialog" aria-label="Results">
      <div class="rays" aria-hidden="true" />
      <div class="lanterns" aria-hidden="true">
        {LANTERNS.map((style, i) => (
          <svg viewBox="0 0 40 56" style={style}>
            <circle cx="20" cy="26" r="20" fill="url(#glow)" />
            <path d="M9 10Q20 4 31 10L35 34Q20 44 5 34Z" fill={i % 3 ? '#ffb74a' : 'var(--c)'} /><path d="M14 10Q20 7 26 10L27 36Q20 39 13 36Z" fill="#fff0b3" opacity=".75" /><path d="M13 39h14l-2 5H15z" fill="#6b3558" />
          </svg>
        ))}
      </div>
      <section class="results">
        <svg class="crest" viewBox="-110 -105 220 140" aria-hidden="true"><use href="#lighthouse" /></svg>
        <h2>{g.turn === me ? 'You lit the Reach!' : `${winner.name} lit the Reach!`}</h2>
        <ol class="final">
          {g.players.map((p, s) => ({ p, s })).sort((a, b) => Number(b.s === g.turn) - Number(a.s === g.turn) || b.p.light - a.p.light).map(({ p, s }, i) => (
            <li style={{ '--c': colours[s], animationDelay: `${1.5 + i * 0.18}s` }}><span class="light">{p.light}</span><div><b>{p.name}{s === me && ' (you)'}</b><small>{tally(g, s)}</small></div></li>
          ))}
        </ol>
        <div class="row">
          {again && <button class="go big" onClick={again}>Play again</button>}
          <button class="plain" onClick={() => setOpen(false)}>See the board</button>
        </div>
        <p>{again ? 'This takes everyone back to the lobby to get ready.' : 'Your host can take everyone back to the lobby for another game.'}</p>
      </section>
    </div>
  )
}
