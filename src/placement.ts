import type { Match } from './game'
import type { Point } from './model'

// Keep steps shorter than the ball radius, even after a slow frame.
export function nudge(game: Match, from: Point, dx: number, dy: number, wide: boolean) {
  const distance = Math.hypot(dx, dy)
  if (!game.hand || game.choice || !distance || !Number.isFinite(distance)) return from
  const scale = Math.min(1, 0.005 / distance)
  const to = { x: from.x + (wide ? dy : dx) * scale, z: from.z + (wide ? -dx : dy) * scale }
  return game.valid(to) ? to : from
}
