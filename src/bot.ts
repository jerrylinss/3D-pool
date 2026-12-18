import { D, R, X, Z, clamp, geometry, type Point } from './model'
import { Match } from './game'
import { STEP, contactImpulse, railRebound, trace } from './physics'
import { DEFAULT_LIFT, resolveCue } from './cue'

const levels = {
  easy: { error: 0.012, cut: 0.51, spread: 0.11, probes: 2, position: 0, kicks: 360 },
  normal: { error: 0.0045, cut: 0.36, spread: 0.055, probes: 4, position: 1, kicks: 540 },
  hard: { error: 0.0014, cut: 0.26, spread: 0.025, probes: 6, position: 1.6, kicks: 720 },
}
function line(a: Point, b: Point) {
  const dx = b.x - a.x,
    dz = b.z - a.z
  const length = Math.hypot(dx, dz) || 1e-8
  return { x: dx / length, z: dz / length, length }
}
const angle = (v: Point) => Math.atan2(v.x, -v.z)
const behind = (b: Point, v: Point, d: number) => ({ x: b.x - v.x * d, z: b.z - v.z * d })
const dot = (a: Point, b: Point) => a.x * b.x + a.z * b.z

type Shot = { angle: number; power: number }
type Candidate = Shot & { value: number }

// Check the next player's easiest clear line. On a miss, leaving the
// opponent screened or far from a legal target is preferable.
function positionValue(game: Match) {
  const white = game.balls[0]
  const legal = game.legal()
  let best = 0
  for (const b of game.balls) {
    if (!legal.includes(b.id)) continue
    const direct = line(white, b)
    if (trace(white, direct, game.balls, game.table).id === b.id)
      best = Math.max(best, 3 - direct.length)
  }
  return best
}

// Run the real cue, physics and turn resolution on independent copies.
// Keep search bounded for phones, even on a crowded eight-ball table.
function evaluate(game: Match, shot: Shot, position: number) {
  const trial = Object.assign(new Match(), game, {
    balls: game.balls.filter((b) => !b.down).map((b) => ({ ...b })),
    groups: [...game.groups],
    score: [...game.score],
    fouls: [...game.fouls],
  })
  const { angle, power } = shot
  const cue = resolveCue(
    game.table,
    trial.balls[0],
    angle,
    { x: 0, z: 0 },
    DEFAULT_LIFT,
    trial.balls,
  )
  trial.start(angle, power / 100, cue.spin, (cue.lift * Math.PI) / 180)
  for (let i = 0; i < 8 / STEP && trial.moving; i++) {
    trial.advance(silent)
    if (trial.balls[0].down) return -100
  }
  if (trial.winner >= 0) return trial.winner === game.turn ? 100 : -200
  if (trial.hand) return -80
  if (trial.moving) return -8
  const keep = trial.turn === game.turn
  const leave = position && positionValue(trial) * position
  return keep ? 30 + leave : -leave
}
const silent = () => {}

export function planShot(game: Match, random = Math.random) {
  const level = levels[game.bot ?? 'normal']
  const { balls, table } = game,
    white = balls[0]
  const legal = game.legal()
  const targets = balls.filter((b) => !b.down && legal.includes(b.id))
  const pockets = geometry(table).pockets
  const noise = () => random() + random() - 1
  if (game.opening) {
    const head = balls.find((b) => b.id === 1)!
    return {
      angle: angle(line(white, head)) + noise() * Math.min(level.error, 0.005),
      power: 86 + Math.round(9 * random()),
    }
  }
  const pots: Candidate[] = [],
    contacts: Candidate[] = []
  let fallback: Candidate = { value: -Infinity, angle: 0, power: 40 }
  for (const target of targets) {
    const direct = line(white, target)
    if (-direct.length > fallback.value)
      fallback = { value: -direct.length, angle: angle(direct), power: 40 }
    for (const offset of [0, 0.5, -0.5, 0.8, -0.8, 0.95, -0.95]) {
      const yaw = angle(direct) + Math.asin((offset * D) / Math.max(D, direct.length))
      const result = trace(white, { x: Math.sin(yaw), z: -Math.cos(yaw) }, balls, table)
      if (result.id === target.id)
        contacts.push({
          value: -direct.length - Math.abs(offset),
          angle: yaw,
          power: 25 + direct.length * 6,
        })
    }
    for (const pocket of pockets) {
      const out = line(target, pocket)
      if (trace(target, out, balls, table, target.id).id !== -2) continue
      // Estimate the throw from the incoming line at the ghost ball,
      // rather than the line between the initial centres.
      const approach = line(white, behind(target, out, D))
      const cosine = dot(approach, out)
      if (cosine < level.cut) continue
      const cut = approach.x * out.z - approach.z * out.x
      const { impulse, tangent } = contactImpulse(cosine, cut)
      const correction = tangent / impulse
      const normal = { x: out.x - out.z * correction, z: out.z + out.x * correction }
      const ghost = behind(target, normal, D / Math.hypot(normal.x, normal.z))
      const incoming = line(white, ghost)
      if (trace(white, incoming, balls, table).id !== target.id) continue
      // Long cue-ball travel magnifies aim error, especially on thin cuts.
      const value =
        4 * cosine - incoming.length - out.length - (incoming.length * out.length) / cosine
      const power = 13 + incoming.length * 4 + (5 + out.length * 5) / cosine
      pots.push({ value, angle: angle(incoming), power })
    }
  }
  if (!pots.length && !contacts.length) {
    for (let i = 0; i < level.kicks; i++) {
      const yaw = (i * 2 * Math.PI) / level.kicks
      const dir = { x: Math.sin(yaw), z: -Math.cos(yaw) }
      const hit = trace(white, dir, balls, table)
      if (hit.id !== -1 || hit.distance >= 5) continue
      const bounce = railRebound(dir.x, dir.z, 0, -hit.normal.x, -hit.normal.z)
      const reflected = line({ x: 0, z: 0 }, bounce)
      const next = trace(behind(hit, reflected, -0.0001), reflected, balls, table)
      if (!legal.includes(next.id)) continue
      const distance = hit.distance + next.distance
      contacts.push({
        value: 3 * dot(reflected, next.normal) - distance,
        angle: yaw,
        power: 31 + distance * 4,
      })
    }
  }
  const byValue = (a: Candidate, b: Candidate) => b.value - a.value
  pots.sort(byValue)
  contacts.sort(byValue)
  const candidates = pots.slice(0, Math.ceil(level.probes / 2))
  // A softer alternative can keep the white out of a pocket or leave a
  // shorter next shot. Retain a legal safety if the pot is unsafe.
  for (const shot of candidates.slice())
    candidates.push({ ...shot, power: shot.power * 0.78, value: shot.value - 0.2 })
  candidates.push(...contacts.slice(0, Math.max(1, level.probes - candidates.length)))
  let best = -Infinity,
    choice = fallback
  for (const shot of candidates) {
    shot.power = Math.round(clamp(shot.power, 14, 96))
    const value = shot.value + evaluate(game, shot, level.position)
    if (value > best) {
      best = value
      choice = shot
    }
  }
  // Keep the chosen line and execution error. The stronger levels can
  // ease off a risky stroke without getting another roll of the aim error.
  const shot = {
    angle: choice.angle + noise() * level.error,
    power: Math.round(clamp(choice.power * (1 + noise() * level.spread), 14, 96)),
  }
  if (level.position && evaluate(game, shot, 0) <= -80) {
    const gentle = { ...shot, power: Math.round(shot.power * 0.76) }
    if (evaluate(game, gentle, 0) > -80) return gentle
  }
  return shot
}

export function prepareTurn(game: Match) {
  // Accept an offered push or dry break. Take ball in hand after an illegal break.
  if (game.choice) game.choice = ''
  if (!game.hand) return
  const legal = game.legal()
  const pockets = geometry(game.table).pockets
  let best = Infinity,
    placement: Point | undefined
  for (const b of game.balls) {
    if (b.down || !legal.includes(b.id)) continue
    for (const pocket of pockets) {
      const dir = line(b, pocket)
      if (dir.length >= best || trace(b, dir, game.balls, game.table, b.id).id !== -2) continue
      for (const d of [0.29, 0.16, 0.085]) {
        const point = behind(b, dir, d)
        if (!game.valid(point) || trace(point, dir, game.balls, game.table).id !== b.id) continue
        best = dir.length
        placement = point
        break
      }
    }
  }
  if (placement && game.place(placement)) return
  for (let z = X + 0.03; z < Z - R; z += 0.1)
    for (let i = 0; i <= 10; i++)
      if (game.place({ x: (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.1, z })) return
}
