import { clamp } from './model'

export type StrokeMode = 'release' | 'swing'
export const REST_GAP = 0.021
export const DRAW_LENGTH = 0.21
export const MAX_DRAG = 174

// Use total travel before committing to an axis. Individual samples often
// contain a few pixels of sideways noise at the start of a backswing.
export function intent(dx: number, dy: number, fine: boolean) {
  if (dy >= 8 && dy >= Math.abs(dx) * 0.8) return 'power'
  if (Math.abs(dx) >= (fine ? 3 : 7) && Math.abs(dx) > Math.abs(dy) * 1.25) return 'rotate'
  return 'pending'
}

// Only use the most recent forward stroke. Stops and changes of direction
// must not contribute speed to a later stroke.
export class MouseStroke {
  private previous = 0
  private lastTime = 0
  armed = false
  private samples: { distance: number; time: number }[] = []
  private finished = false

  update(distance: number, time: number) {
    if (this.finished) return { back: 0, power: 0, contact: false }
    const forward = this.previous - distance
    if (distance >= 18) this.armed = true
    if (forward <= 0) {
      if (forward < 0) this.samples = []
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
    const power = clamp(Math.round(speed * 65), 0, 100)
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
