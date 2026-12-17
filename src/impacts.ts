import { clamp } from './model'
import type { Sound } from './physics'
import cueSoft from './audio/cue-soft.wav?inline'
import cueFirm from './audio/cue-firm.wav?inline'
import ballSoft from './audio/ball-soft.wav?inline'
import ball from './audio/ball.wav?inline'
import ballFirm from './audio/ball-firm.wav?inline'
import pocket from './audio/pocket.wav?inline'
import pocketFast from './audio/pocket-fast.wav?inline'

// KVV Audio, CC BY 4.0. See the in-game credits and README for the sources.
// Inline the short clips so a file:// build needs no external media requests.
const clips = { cueSoft, cueFirm, ballSoft, ball, ballFirm, pocket, pocketFast }
type Kind = Parameters<Sound>[0]
export function contactClip(kind: Exclude<Kind, 'roll'>, speed: number): keyof typeof clips {
  switch (kind) {
    case 'cue':
      return speed < 4 ? 'cueSoft' : 'cueFirm'
    case 'ball':
      return speed < 1.2 ? 'ballSoft' : speed < 3.5 ? 'ball' : 'ballFirm'
    case 'rail':
      return 'cueSoft'
    case 'pot':
      return speed < 2.2 ? 'pocket' : 'pocketFast'
  }
}

// Low, irregular cloth noise underneath the recorded impacts.
function clothNoise(ctx: AudioContext) {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.15), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  let noise = 0
  for (let i = 0; i < data.length; i++) {
    noise = 0.94 * noise + 0.06 * (Math.random() - 0.5)
    data[i] = noise * 0.17 * Math.min(1, i / 600, (data.length - 1 - i) / 900)
  }
  return buffer
}

export function sound() {
  let ctx: AudioContext | undefined,
    nextClick = 0
  const buffers = new Map<keyof typeof clips | 'roll', AudioBuffer>()
  function unlock() {
    if (!ctx) {
      ctx = new AudioContext()
      buffers.set('roll', clothNoise(ctx))
      for (const key of Object.keys(clips) as (keyof typeof clips)[]) {
        const bytes = Uint8Array.from(atob(clips[key].split(',')[1]), (c) => c.charCodeAt(0))
        void ctx
          .decodeAudioData(bytes.buffer)
          .then((buffer) => buffers.set(key, buffer))
          .catch((error) => console.warn('无法解码台球音效', key, error))
      }
    }
    if (ctx.state === 'suspended') void ctx.resume()
  }
  function hit(kind: Kind, v: number, x: number, z: number, volume: number) {
    if (!ctx || !volume || (v < 0.18 && kind !== 'pot')) return
    const buffer = buffers.get(kind === 'roll' ? 'roll' : contactClip(kind, v))
    if (!buffer) return
    let t = ctx.currentTime
    if (kind === 'ball') {
      if (nextClick > t + 0.014) return
      t = Math.max(t, nextClick)
      nextClick = t + 0.006
    }
    const source = ctx.createBufferSource(),
      gain = ctx.createGain(),
      pan = ctx.createStereoPanner()
    const strength = clamp(Math.sqrt(v / 6), 0.13, 1)
    const level =
      kind === 'pot'
        ? 0.42 + 0.28 * strength
        : strength * { cue: 0.52, ball: 0.79, rail: 0.48, roll: 0.62 }[kind]
    gain.gain.value = (volume * level) / (1 + Math.abs(z) * 0.27)
    pan.pan.value = clamp(x, -0.8, 0.8)
    source.buffer = buffer
    source.playbackRate.value = (kind === 'rail' ? 0.73 : 1) * (0.98 + 0.04 * Math.random())
    if (kind === 'rail') {
      // Attenuate the hard attack to model the rubber cushion.
      const rubber = ctx.createBiquadFilter()
      rubber.type = 'lowpass'
      rubber.frequency.value = 600 + strength * 600
      source.connect(rubber).connect(gain)
    } else source.connect(gain)
    gain.connect(pan).connect(ctx.destination)
    source.start(t)
  }
  return { unlock, hit, close: () => ctx?.close() }
}
