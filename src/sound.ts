import { useEffect, useRef, useState } from 'preact/hooks'
import { waitingOn } from '../shared/engine.ts'
import type { View } from '../shared/engine.ts'

// Every sound is made here from tones and noise, so there are no audio files to load.
let ctx: AudioContext | undefined
let out: GainNode
let noise: AudioBuffer
let muted = localStorage.getItem('muted') === 'yes'

function start() {
  if (ctx) return void ctx.resume()
  ctx = new AudioContext()
  const rate = ctx.sampleRate
  noise = ctx.createBuffer(1, rate * 2, rate)
  noise.getChannelData(0).forEach((_, i, d) => { d[i] = Math.random() * 2 - 1 })
  // A fading burst of noise makes a soft, open-air echo.
  const tail = ctx.createBuffer(2, rate * 1.6, rate)
  for (const c of [0, 1]) tail.getChannelData(c).forEach((_, i, d) => { d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3 })
  const echo = new ConvolverNode(ctx, { buffer: tail }), wet = new GainNode(ctx, { gain: 0.3 })
  out = new GainNode(ctx, { gain: muted ? 0 : 0.5 })
  const limit = new DynamicsCompressorNode(ctx)
  out.connect(limit)
  out.connect(echo).connect(wet).connect(limit)
  limit.connect(ctx.destination)
}
// Browsers only allow sound after the player has touched the page.
addEventListener('pointerdown', start)
addEventListener('keydown', start)

interface Tone { at?: number; len?: number; vol?: number; type?: OscillatorType; to?: number }
function tone(freq: number, { at = 0, len = 0.4, vol = 0.2, type = 'sine', to = freq }: Tone = {}) {
  const t = ctx!.currentTime + at
  const osc = new OscillatorNode(ctx!, { type, frequency: freq }), env = new GainNode(ctx!, { gain: 0 })
  osc.frequency.exponentialRampToValueAtTime(to, t + len)
  env.gain.setValueAtTime(0, t)
  env.gain.linearRampToValueAtTime(vol, t + 0.008)
  env.gain.exponentialRampToValueAtTime(0.0001, t + len)
  osc.connect(env).connect(out)
  osc.start(t)
  osc.stop(t + len)
}
function hiss(type: BiquadFilterType, freq: number, { at = 0, len = 0.1, vol = 0.3, to = freq }: Tone = {}) {
  const t = ctx!.currentTime + at
  const src = new AudioBufferSourceNode(ctx!, { buffer: noise, loop: true })
  const filter = new BiquadFilterNode(ctx!, { type, frequency: freq, Q: 1.2 }), env = new GainNode(ctx!, { gain: vol })
  filter.frequency.exponentialRampToValueAtTime(to, t + len)
  env.gain.setValueAtTime(vol, t)
  env.gain.exponentialRampToValueAtTime(0.0001, t + len)
  src.connect(filter).connect(env).connect(out)
  src.start(t, Math.random())
  src.stop(t + len)
}
const bell = (freq: number, at = 0, vol = 0.16) => {
  tone(freq, { at, len: 1.1, vol })
  tone(freq * 2.76, { at, len: 0.35, vol: vol * 0.3 })
}

const SCALE = [392, 440, 523.25, 587.33, 659.25, 783.99, 880, 1046.5]
const play = {
  dice() {
    for (const at of [0, 0.07, 0.16, 0.27, 0.42, 0.6]) hiss('bandpass', 1500 + Math.random() * 1400, { at, len: 0.05, vol: 0.55 - at * 0.5 })
  },
  gain: (res: number, at: number) => bell(SCALE[res + 2], at, 0.13),
  road() {
    for (const at of [0, 0.09, 0.18]) { tone(190 + at * 400, { at, len: 0.09, vol: 0.28, type: 'triangle' }); hiss('lowpass', 900, { at, len: 0.05 }) }
  },
  town() {
    tone(110, { len: 0.16, vol: 0.4, type: 'triangle', to: 70 })
    hiss('bandpass', 500, { at: 0.18, len: 0.5, vol: 0.2, to: 3000 })
    bell(SCALE[2], 0.25); bell(SCALE[5], 0.37)
  },
  lighthouse() {
    tone(82, { len: 0.3, vol: 0.5, type: 'triangle', to: 55 })
    ;[0, 2, 4, 7].forEach((n, i) => bell(SCALE[n], 0.2 + i * 0.12, 0.17))
  },
  robber() {
    for (const at of [0, 0.16, 0.34]) { tone(120, { at, len: 0.09, vol: 0.35, type: 'triangle', to: 80 }); hiss('lowpass', 700, { at, len: 0.05, vol: 0.25 }) }
    for (const at of [0.55, 0.61, 0.69]) tone(2100 + at * 900, { at, len: 0.14, vol: 0.07, type: 'triangle' })
  },
  omen: () => [7, 4, 6, 3].forEach((n, i) => tone(SCALE[n] * 2, { at: i * 0.07, len: 0.6, vol: 0.07, type: 'triangle' })),
  offer() { bell(SCALE[3], 0, 0.14); bell(SCALE[4], 0.14, 0.14) },
  trade() { for (const at of [0, 0.08, 0.16]) tone(1300 + at * 2500, { at, len: 0.12, vol: 0.1, type: 'triangle' }) },
  turn() { bell(SCALE[1], 0, 0.18); bell(SCALE[4], 0.16, 0.18) },
  win() {
    ;[[0, 0], [2, 0.18], [4, 0.36], [3, 0.72], [5, 0.9], [7, 1.2]].forEach(([n, at]) => { bell(SCALE[n], at, 0.2); tone(SCALE[n] / 2, { at, len: 0.7, vol: 0.12, type: 'triangle' }) })
    for (const f of [261.63, 392, 523.25, 659.25]) tone(f, { at: 1.2, len: 3.2, vol: 0.1, type: 'triangle' })
    for (let i = 0; i < 9; i++) hiss('bandpass', 600, { at: 1.3 + i * 0.28, len: 0.6, vol: 0.07, to: 4000 })
  },
}

export function useMute() {
  const [off, setOff] = useState(muted)
  return [off, () => {
    muted = !muted
    localStorage.setItem('muted', muted ? 'yes' : 'no')
    if (ctx) out.gain.value = muted ? 0 : 0.5
    setOff(muted)
  }] as const
}

/** Plays whatever changed between one state of the table and the next. */
export function useSounds(g: View, me: number) {
  const last = useRef(g)
  useEffect(() => {
    const was = last.current
    last.current = g
    if (was === g || ctx?.state !== 'running') return
    if (g.phase === 'over') return was.phase === 'over' ? undefined : play.win()
    const count = (v: View, lit: number) => v.verts.filter((b) => b?.lit === lit).length
    const roads = (v: View) => v.edges.filter((s) => s !== null).length
    if (was.phase !== 'over') {
      if (g.roll && g.roll.id !== was.roll?.id) {
        play.dice()
        g.roll.gains.filter((x) => x.seat === me).forEach((x, i) => play.gain(x.res, 1.5 + i * 0.12))
      }
      if (g.robber !== was.robber) play.robber()
      if (roads(g) > roads(was)) play.road()
      if (count(g, 2) > count(was, 2)) play.lighthouse()
      else if (count(g, 1) > count(was, 1)) play.town()
      if (g.players.some((p, s) => p.omenCount !== was.players[s].omenCount)) play.omen()
      const counters = (v: View) => Object.keys(v.offer?.counters ?? {}).length
      if (g.turn === me ? counters(g) > counters(was) : g.offer && !was.offer) play.offer()
      const said = g.log.at(-1)!.text
      if (said.startsWith('traded') && said !== was.log.at(-1)!.text) play.trade()
    }
    if (waitingOn(g).includes(me) && !waitingOn(was).includes(me)) play.turn()
  }, [g])
}
