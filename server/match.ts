import { defaultChase, Match } from '../src/game'
import { MAX_MANUAL_LIFT, resolveCue } from '../src/cue'
import { chaseCounts, type Point } from '../src/model'
import { MAX_DRAW_LENGTH, REST_GAP } from '../src/stroke'
import {
  defaultRules,
  type RoomRules,
  type Aim,
  type Action,
  type Guide,
  type Seat,
} from '../shared/room'

export const validGuide = (n: unknown): n is Guide => n === 0 || n === 1 || n === 2
const point = (p: Point) => p && Number.isFinite(p.x) && Number.isFinite(p.z)
export function readRules(input: RoomRules = defaultRules): RoomRules | null {
  if (!input) return null
  const { mode, seconds, rounds } = input
  if (
    ![8, 9, 'chase'].includes(mode) ||
    !Number.isInteger(seconds) ||
    seconds < 0 ||
    seconds > 600 ||
    !Number.isInteger(rounds) ||
    rounds < 0 ||
    rounds > 99
  )
    return null
  const chase = { ...defaultChase }
  if (mode === 'chase') {
    if (!input.chase || !chaseCounts.includes(input.chase.count)) return null
    chase.count = input.chase.count
    for (const key of ['big', 'golden', 'small', 'normal', 'foul'] as const) {
      const n = input.chase[key]
      if (!Number.isInteger(n) || n < (key === 'foul' ? 0 : 1) || n > 99) return null
      chase[key] = n
    }
  }
  return { mode, seconds, rounds, chase }
}
const poseValid = ({ angle, lift, spin }: Pick<Aim, 'angle' | 'lift' | 'spin'>) =>
  Number.isFinite(angle) &&
  Math.abs(angle) <= Math.PI * 2 &&
  point(spin) &&
  Math.hypot(spin.x, spin.z) <= 1 + 1e-8 &&
  Number.isFinite(lift) &&
  lift >= 0 &&
  lift <= MAX_MANUAL_LIFT
export function preview(g: Match, seat: Seat, a: Aim): Aim | null {
  if (
    !a ||
    g.turn !== seat ||
    g.moving ||
    g.choice ||
    g.winner >= 0 ||
    !poseValid(a) ||
    !Number.isFinite(a.back) ||
    a.back < -REST_GAP ||
    a.back > MAX_DRAW_LENGTH ||
    typeof a.locked !== 'boolean'
  )
    return null
  const p = a.placement
  if (p !== null && (!g.hand || !point(p) || !g.valid(p))) return null
  return {
    revision: a.revision,
    angle: a.angle,
    lift: a.lift,
    spin: { x: a.spin.x, z: a.spin.z },
    back: a.back,
    locked: a.locked,
    placement: p ? { x: p.x, z: p.z } : null,
  }
}

export function play(g: Match, seat: Seat, a: Action) {
  if (g.moving || g.winner >= 0 || g.turn !== seat) return false
  if (g.choice === 'break') {
    if (a.type === 'rebreak' || a.type === 'passBreak') {
      g.reset(8, false, true)
      g.turn = g.breaker = a.type === 'rebreak' ? seat : 1 - seat
    } else if (a.type === 'free') g.choice = ''
    else if (a.type === 'accept' && !g.shot.pots.includes(0)) {
      g.choice = ''
      g.hand = ''
      g.message = ''
    } else return false
    return true
  }
  if (g.choice) {
    if (g.mode !== 9 || (a.type !== 'pass' && a.type !== 'accept')) return false
    if (a.type === 'pass') g.turn = 1 - seat
    g.choice = ''
    g.message = ''
    return true
  }
  if (g.hand) return a.type === 'place' && !!point(a.point) && g.place(a.point)
  if (a.type === 'togglePush' && g.mode === 9 && g.canPush) {
    g.push = !g.push
    return true
  }
  if (a.type === 'head' && g.opening) {
    g.hand = 'head'
    return true
  }
  if (a.type !== 'strike') return false
  const { angle, power, spin, lift } = a
  if (!poseValid(a) || !Number.isFinite(power) || power <= 0 || power > 100) return false
  const pose = resolveCue(g.table, g.balls[0], angle, spin, lift, g.balls)
  g.start(angle, power / 100, pose.spin, (pose.lift * Math.PI) / 180)
  return g.moving
}
