import { D, R, X, Z, clamp, geometry, type Point } from './model'
import type { Match } from './game'
import { events, STEP, step, strike, trace } from './physics'
import { DEFAULT_LIFT, resolveCue } from './cue'

const levels = {
  easy: { error: 0.028, cut: 0.69, spread: 0.18 },
  normal: { error: 0.009, cut: 0.5, spread: 0.09 },
  hard: { error: 0.002, cut: 0.32, spread: 0.04 },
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

// Test only the final candidate on an isolated copy, never the live match.
// A softer shot can prevent the cue ball running through into a pocket.
function scratchRisk(game: Match, yaw: number, power: number) {
  const balls = game.balls.filter((b) => !b.down).map((b) => ({ ...b }))
  const cue = resolveCue(game.table, balls[0], yaw, { x: 0, z: 0 }, DEFAULT_LIFT, balls)
  strike(balls[0], yaw, power / 100, cue.spin.x, cue.spin.z, (cue.lift * Math.PI) / 180)
  const shot = events()
  for (let i = 0; i < 6 / STEP && step(balls, game.table, shot); i++) {
    if (balls[0].down) return true
    if (shot.first && Math.hypot(balls[0].vx, balls[0].vz) < 0.01) break
  }
  return false
}

// Plan from the visible table. All shots still go through resolveCue and Match.start.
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
      angle: angle(line(white, head)) + noise() * 0.006,
      power: 83 + Math.round(10 * random()),
    }
  }
  let best = -Infinity,
    aim = 0,
    power = 38
  function offer(value: number, yaw: number, strength: number) {
    if (value <= best) return
    best = value
    aim = yaw
    power = strength
  }
  for (const target of targets) {
    const direct = line(white, target)
    offer(-10 - direct.length, angle(direct), 48)
    // Prefer a legal contact over a low probability cut through traffic.
    for (const offset of [0, 0.55, -0.55, 0.87, -0.87]) {
      const yaw = angle(direct) + Math.asin((offset * D) / Math.max(D, direct.length))
      const result = trace(white, { x: Math.sin(yaw), z: -Math.cos(yaw) }, balls, table)
      if (result.id === target.id)
        offer(-direct.length - Math.abs(offset), yaw, 32 + direct.length * 7)
    }
    for (const pocket of pockets) {
      const out = line(target, pocket)
      if (trace(target, out, balls, table, target.id).id !== -2) continue
      // Offset the ghost contact slightly to compensate for cut-induced throw.
      const cut = direct.x * out.z - direct.z * out.x
      const correction = game.bot === 'easy' ? 0 : clamp(cut * 0.14, -0.042, 0.042)
      const normal = { x: out.x - out.z * correction, z: out.z + out.x * correction }
      const ghost = behind(target, normal, D / Math.hypot(normal.x, normal.z))
      const incoming = line(white, ghost)
      const cosine = dot(incoming, out)
      if (cosine < level.cut || trace(white, incoming, balls, table).id !== target.id) continue
      const value = 10 + 4 * cosine - incoming.length - 1.3 * out.length
      const strength = 14 + incoming.length * 4 + (5 + out.length * 5) / cosine
      offer(value, angle(incoming), strength)
    }
  }
  if (best < -5 && game.bot !== 'easy') {
    // Search one-cushion escapes when every direct line is obstructed.
    for (let i = 0; i < 360; i++) {
      const yaw = (i * Math.PI) / 180
      const dir = { x: Math.sin(yaw), z: -Math.cos(yaw) }
      const hit = trace(white, dir, balls, table)
      if (hit.id !== -1 || hit.distance >= 5) continue
      const reflected = behind(dir, hit.normal, 2 * dot(dir, hit.normal))
      const next = trace(behind(hit, reflected, -0.0001), reflected, balls, table)
      if (legal.includes(next.id)) offer(-3 + dot(reflected, next.normal), yaw, 45)
    }
  }
  const yaw = aim + noise() * level.error
  let strength = Math.round(clamp(power * (1 + noise() * level.spread), 14, 96))
  if (game.bot === 'hard' && best > 0 && scratchRisk(game, yaw, strength)) {
    const gentle = Math.round(strength * 0.75)
    if (!scratchRisk(game, yaw, gentle)) strength = gentle
  }
  return { angle: yaw, power: strength }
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
