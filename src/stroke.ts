import { clamp } from './model'
export const MIN_PITCH = 7
export const MAX_PITCH = 44

export type StrokeMode = 'release' | 'swing'
export const REST_GAP = 0.021
export const DRAW_LENGTH = 0.3
export const MAX_DRAW_LENGTH = 0.36
export const tuningFields = [
  ['draw', '后拉行程', 18, MAX_DRAW_LENGTH * 100, 1, 'cm'],
  ['travel', '满杆滑动距离', 60, 150, 5, '%'],
  ['distance', '距离影响', 0, 100, 5, '%'],
  ['speed', '速度灵敏度', 50, 180, 5, '%'],
  ['time', '用时影响', 0, 100, 5, '%'],
  ['window', '末段测速时长', 30, 150, 5, 'ms'],
] as const
export type Tuning = Record<(typeof tuningFields)[number][0], number>
export function defaultTuning(touch: boolean): Tuning {
  return {
    draw: DRAW_LENGTH * 100,
    travel: 100,
    distance: touch ? 50 : 35,
    speed: 100,
    time: 15,
    window: 75,
  }
}
export function readTuning(touch: boolean, saved?: Partial<Tuning>) {
  const settings = defaultTuning(touch)
  for (const [key, , min, max] of tuningFields) {
    const value = saved?.[key]
    if (typeof value === 'number' && Number.isFinite(value)) settings[key] = clamp(value, min, max)
  }
  return settings
}
export const MAX_DRAG = 174

// Use CSS pixels, normalized for the shorter travel available in landscape.
export function dragScale(height: number, touch: boolean) {
  return touch ? MAX_DRAG / clamp(height * 0.235, 80, 165) : 1
}
// Keep finesse strokes unchanged and ramp up only the upper half of touch power.
export function strikePower(percent: number, touch: boolean) {
  const power = percent / 100
  return power + (touch ? 0.15 * Math.max(0, 2 * power - 1) ** 2 : 0)
}
export function reachRatio(draw: number, tuning: Tuning) {
  return clamp(draw / ((MAX_DRAG * tuning.travel) / 100), 0, 1)
}

// Speed is in normalised pixels/ms, independent of the chosen full-draw travel.
// The final sampling window tracks acceleration. The duration penalty uses
// the entire last push (or pull for release), never earlier practice swings.
export function strokePower(
  draw: number,
  speed: number,
  ms: number,
  touch: boolean,
  tuning: Tuning,
  mode: StrokeMode,
) {
  const reach = reachRatio(draw, tuning)
  if (!reach || (mode === 'swing' && speed <= 0)) return 0
  const pace = clamp((speed * tuning.speed) / 125, 0, 1.5)
  const timing = 1 / (1 + ((tuning.time / 100) * ms) / 300)
  const velocity = mode === 'release' ? 0.35 + 0.65 * pace : pace
  const travel = (reach * tuning.draw) / (DRAW_LENGTH * 100)
  const power = travel ** (tuning.distance / 100) * velocity * timing
  // Guard very short flicks, then allow a fast mid-length stroke to hit hard.
  const limit = touch ? 1.12 * reach + Math.max(0, reach - 0.22) : 3 * reach
  return Math.round(100 * Math.min(1, limit, power))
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
    pitch: clamp(pitch + dy * 0.105 * factor, MIN_PITCH, MAX_PITCH),
  }
}

// Keep enough of the oldest segment to interpolate a partial sample.
export class SpeedWindow {
  private samples: { distance: number; time: number }[] = []
  reset(distance: number, time: number) {
    this.samples = [{ distance, time }]
  }
  measure(distance: number, time: number, window: number) {
    const cutoff = time - window
    this.samples.push({ distance, time })
    while (this.samples.length > 1 && this.samples[1].time <= cutoff) this.samples.shift()
    if (this.samples.length < 2) return 0
    const [first, second] = this.samples
    const start = Math.max(cutoff, first.time)
    const fraction = (start - first.time) / Math.max(0.01, second.time - first.time)
    const travel = distance - first.distance - (second.distance - first.distance) * fraction
    return travel / Math.max(8, time - start)
  }
}

// Only use the most recent forward stroke. Stops and changes of direction
// must not contribute speed to a later stroke.
export class MouseStroke {
  private backswing = 0
  private previous = 0
  private lastTime = 0
  private pushStart = 0
  armed = false
  private speed = new SpeedWindow()
  private pushing = false
  private finished = false

  update(distance: number, time: number, touch = false, tuning = defaultTuning(touch)) {
    if (this.finished) return { back: 0, power: 0, contact: false }
    const forward = this.previous - distance
    if (distance >= 18) this.armed = true
    if (forward <= 0) {
      if (forward < 0) {
        this.backswing = Math.max(0, distance)
        this.pushing = false
      }
    } else {
      if (!this.pushing) {
        this.pushing = true
        this.pushStart = this.lastTime
        this.speed.reset(-this.previous, this.lastTime)
      }
    }
    this.previous = distance
    this.lastTime = time
    const speed = this.pushing ? this.speed.measure(-distance, time, tuning.window) : 0
    const power = strokePower(this.backswing, speed, time - this.pushStart, touch, tuning, 'swing')
    const contact = this.armed && distance <= 0 && forward > 0
    this.finished = contact
    // A full forward stroke returns the pointer to the mouse-down position.
    const back = (reachRatio(distance, tuning) * tuning.draw) / 100
    return {
      back: this.armed ? back - REST_GAP * Math.max(0, 1 - Math.max(distance, 0) / 18) : back,
      power: contact ? Math.max(2, power) : power,
      contact,
    }
  }
}
