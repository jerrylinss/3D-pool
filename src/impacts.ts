import { clamp } from './model'

// Short filtered noise transients over damped contact and body resonances.
// Each pocket contact is independent, so the tail never loops the first hit.
export function impactSamples(
  samples: Float32Array,
  rate: number,
  kind: 'cue' | 'pot',
  speed: number,
  random = Math.random,
) {
  const hardness = clamp(speed / 6, 0, 1)
  const variation = 0.95 + random() * 0.1
  function knock(delay: number, frequency: number, decay: number, level: number, snap: number) {
    const start = Math.round(delay * rate)
    let low = 0
    for (let i = start; i < Math.min(samples.length, start + rate * decay * 7); i++) {
      const t = (i - start) / rate
      const phase = 2 * Math.PI * frequency * variation * t
      const noise = random() * 2 - 1
      low += 0.22 * (noise - low)
      const body = 0.44 * Math.sin(phase) + 0.23 * Math.sin(phase * 2.36) + low * 0.3
      samples[i] +=
        level * (body * Math.exp(-t / decay) + snap * (noise - low) * Math.exp(-t / 0.0016))
    }
  }
  if (kind === 'cue') {
    knock(0, 1240 + hardness * 280, 0.004, 0.68, 0.38 + hardness * 0.24)
    knock(0.001, 395, 0.009, 0.34, 0.08)
  } else {
    const bottom = 0.088 - hardness * 0.03 + random() * 0.014
    knock(0, 490, 0.009, 0.43, 0.26)
    knock(bottom, 163, 0.023, 0.92, 0.19)
    knock(bottom + 0.048 + random() * 0.02, 335, 0.012, 0.45, 0.21)
    knock(bottom + 0.101 + random() * 0.025, 244, 0.014, 0.21, 0.15)
  }
}
