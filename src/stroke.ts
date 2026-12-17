import { clamp } from './model'
import { MIN_PITCH, MAX_PITCH } from './scene/camera'

export type StrokeMode = 'release' | 'swing'
export const REST_GAP = 0.021
export const DRAW_LENGTH = 0.21
export const MAX_DRAG = 174

// Use CSS pixels, normalized for the shorter travel available in landscape.
export function dragScale(height: number, touch: boolean) {
  return touch ? MAX_DRAG / clamp(height * 0.235, 80, 165) : 1
}
export function swingPower(draw: number, speed: number, touch = false) {
  // Distance bounds the energy available to a short stroke. Forward speed
  // is sampled immediately before impact, not averaged over warm-up strokes.
  const reach = clamp(draw / MAX_DRAG, 0, 1)
  const pace = clamp(speed / 1.25, 0, 1.5)
  // A short touch gesture can end in a single very fast sample. Bound its
  // energy by travel while preserving the full range for long strokes.
  if (touch) return Math.round(100 * reach ** 0.94 * Math.min(1, pace ** 0.8))
  return clamp(Math.round(100 * Math.sqrt(reach) * pace), 0, 100)
}

// Use travelled pixels rather than event counts so that a high-polling
// mouse and a touchpad get the same horizontal-drift suppression.
export class PanFilter {
  private horizontal = 0
  private vertical = 0
  private level = false
  reset() {
    this.horizontal = 0
    this.vertical = 0
    this.level = false
  }
  filter(dx: number, dy: number) {
    const keep = Math.max(0, 1 - Math.hypot(dx, dy) / 32)
    this.horizontal = this.horizontal * keep + Math.abs(dx)
    this.vertical = this.vertical * keep + dy
    // A clear vertical reversal should not be cancelled by older samples.
    if (Math.abs(dy) >= 2 && Math.abs(dy) > Math.abs(dx) * 1.2) {
      this.level = false
      this.vertical = dy
      this.horizontal = Math.abs(dx)
      return dy
    }
    const slope = Math.abs(this.vertical)
    if (this.level) {
      if (slope > Math.max(3, this.horizontal * 0.22)) this.level = false
    } else if (this.horizontal > 0 && slope <= Math.max(1, this.horizontal * 0.1)) this.level = true
    return this.level ? 0 : dy
  }
}

export function aimDrag(
  angle: number,
  pitch: number,
  dx: number,
  dy: number,
  sense: number,
  fine: boolean,
) {
  const factor = sense * (fine ? 0.06 : 1)
  return {
    angle: angle + dx * 0.003 * factor,
    pitch: clamp(pitch - dy * 0.105 * factor, MIN_PITCH, MAX_PITCH),
  }
}

// Only use the most recent forward stroke. Stops and changes of direction
// must not contribute speed to a later stroke.
export class MouseStroke {
  private backswing = 0
  private previous = 0
  private lastTime = 0
  armed = false
  private samples: { distance: number; time: number }[] = []
  private finished = false

  update(distance: number, time: number, touch = false) {
    if (this.finished) return { back: 0, power: 0, contact: false }
    const forward = this.previous - distance
    if (distance >= 18) this.armed = true
    if (forward <= 0) {
      if (forward < 0) {
        this.backswing = Math.max(0, distance)
        this.samples = []
      }
    } else {
      if (!this.samples.length) this.samples.push({ distance: this.previous, time: this.lastTime })
      this.samples.push({ distance, time })
    }
    this.previous = distance
    this.lastTime = time
    const cutoff = time - 75
    while (this.samples.length > 1 && this.samples[1].time <= cutoff) this.samples.shift()
    let speed = 0
    if (this.samples.length >= 2) {
      const [first, second] = this.samples
      const start = Math.max(cutoff, first.time)
      const fraction = (start - first.time) / Math.max(0.01, second.time - first.time)
      const travel = first.distance + (second.distance - first.distance) * fraction - distance
      speed = travel / Math.max(8, time - start)
    }
    const power = swingPower(this.backswing, speed, touch)
    const contact = this.armed && distance <= 0 && forward > 0
    this.finished = contact
    // A full forward stroke returns the pointer to the mouse-down position.
    const back = clamp(distance / MAX_DRAG, 0, 1) * DRAW_LENGTH
    return {
      back: this.armed ? back - REST_GAP * Math.max(0, 1 - Math.max(distance, 0) / 18) : back,
      power: contact ? Math.max(2, power) : power,
      contact,
    }
  }
}
