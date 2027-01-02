import type { ComponentChildren } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import { CARDS, COST, LIMIT } from '../shared/engine.ts'
import type { Hand, Penalty, Settings } from '../shared/engine.ts'
import { Icon } from './icons.tsx'

/** How much of a hand a 7 takes, in words. */
export const share = (loss: number) => (loss === 2 ? 'half' : loss === 3 ? 'a third' : 'nothing')
export const penalty = ({ safe, loss }: Penalty) => (loss ? `On a 7, anyone holding more than ${safe} resources gives up ${share(loss)}, rounded down.` : 'On a 7, nobody gives up resources.')
export const fairDice = 'Fair dice deal from a shuffled deck of all 36 rolls, so each number comes up about as often as it should.'

export const Cards = ({ hand }: { hand: Hand }) => (
  <span class="cards">{hand.flatMap((n, r) => (n ? [<span>{n}<Icon res={r} /></span>] : []))}</span>
)

/** Takes the keyboard's focus while open if the player can close it, then gives it back. */
export function Sheet({ title, close, children }: { title: string; close?: () => void; children: ComponentChildren }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close?.() }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })
  const sheet = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!close) return
    const before = document.activeElement as HTMLElement | null
    sheet.current!.focus()
    return () => before?.focus()
  }, [])
  return (
    <section ref={sheet} tabIndex={-1} class="paper sheet" role="dialog" aria-label={title}>
      <header><h2>{title}</h2>{close && <button class="link" onClick={close}>Close</button>}</header>
      {children}
    </section>
  )
}

export const Help = ({ rule, close }: { rule: Penalty & Pick<Settings, 'goal' | 'fair'>; close: () => void }) => (
  <Sheet title="How to play" close={close}>
    <p>Be first to <b>{rule.goal} victory points</b> on your own turn. A town is worth 1 and a lighthouse 2.</p>
    <h3>Getting started</h3>
    <ul class="help">
      <li>Everyone places a town and a road, then a second of each in reverse order. Your second town collects one resource from each island it touches.</li>
      <li>Build where three islands meet. The dots under a number show how often it’s rolled: gold 6s and 8s come up most.</li>
      <li>Aim for a mix of resources. Wood and brick make roads, and ore and grain make lighthouses.</li>
    </ul>
    <h3>Your turn</h3>
    <ul class="help">
      <li><b>Roll.</b> Islands with that number give one resource to each town on their corners, and two to each lighthouse. {rule.fair && fairDice}</li>
      <li><b>Trade</b> with players, or with the bank at 4 of one resource for 1 of another. A town beside a balloon dock gets a better rate.</li>
      <li><b>Build</b> as much as you can pay for. Roads join your own roads and towns. A town needs a free corner on your road, at least two edges from any other town. A lighthouse replaces one of your towns.</li>
    </ul>
    <h3>The robber</h3>
    <p>{penalty(rule)} Whoever rolled moves the robber. It blocks that island, and they take a resource from someone beside it.</p>
    <h3>Development cards</h3>
    <p>Play one a turn, before or after rolling, but not on the turn you buy it.</p>
    <ul class="help">{Object.values(CARDS).map(([name, does]) => <li><b>{name}:</b> {does}</li>)}</ul>
    <h3>Bonus points</h3>
    <ul class="help">
      <li><b>Longest Road:</b> 2 victory points for the longest unbroken line of at least 5 roads.</li>
      <li><b>Largest Army:</b> 2 victory points for playing the most Knights, at least 3.</li>
    </ul>
    <h3>Limits</h3>
    <p>You have {LIMIT.road} roads, {LIMIT.town} towns and {LIMIT.lighthouse} lighthouses. Turning a town into a lighthouse gives you that town back to build again. Everyone buys development cards from one deck of 25, or 34 on the maps for six. Once it’s empty, there are no more.</p>
    <h3>Running out</h3>
    <p>If a roll owes more of a resource than the bank has, nobody gets any, unless only one player is owed. If your time runs out, or you lose connection for two minutes on your turn, the game makes the simplest moves for you. Nobody else can play your turn.</p>
    <h3>Costs</h3>
    <ul class="costs">{Object.entries(COST).map(([k, c]) => <li>{k}<Cards hand={c} /></li>)}</ul>
  </Sheet>
)
