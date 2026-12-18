import { test, expect } from 'vitest'
import { Match } from '../src/game'
import { ball, D, X, R } from '../src/model'
import { nudge } from '../src/placement'

test('portrait and landscape nudges follow the overhead camera and only preview', () => {
  const g = new Match()
  const white = g.balls[0]
  g.hand = 'any'
  const p = { x: 0, z: 0 }
  expect(nudge(g, p, 0.001, 0, false)).toEqual({ x: 0.001, z: 0 })
  expect(nudge(g, p, 0.001, 0, true)).toEqual({ x: 0, z: -0.001 })
  expect(nudge(g, p, 0, -0.001, true)).toEqual({ x: -0.001, z: 0 })
  expect(nudge(g, p, 0, -0.001, false)).toEqual({ x: 0, z: -0.001 })
  expect(g.balls[0]).toBe(white)
  expect(g.hand).toBe('any')
})

test('wheel preserves last valid position at the head line, rails and other balls', () => {
  const g = new Match()
  const p = { x: X - R, z: X + 0.0001 }
  g.hand = 'head'
  expect(nudge(g, p, 0, -0.001, false)).toBe(p)
  expect(nudge(g, p, 0.001, 0, false)).toBe(p)
  g.balls.push(ball(10, p.x - D - 0.0001, p.z))
  expect(nudge(g, p, -0.001, 0, false)).toBe(p)
  expect(g.place(p)).toBe(true)
  expect(nudge(g, p, 0, 0.001, false)).toBe(p)
})
