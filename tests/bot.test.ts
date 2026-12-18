import { describe, expect, it } from 'vitest'
import { Match } from '../src/game'
import { ball } from '../src/model'
import { DEFAULT_LIFT, resolveCue } from '../src/cue'
import { planShot, prepareTurn } from '../src/bot'
import { trace } from '../src/physics'

function play(game: Match, power?: number) {
  prepareTurn(game)
  const shot = planShot(game, () => 0.5)
  const cue = resolveCue(
    game.table,
    game.balls[0],
    shot.angle,
    { x: 0, z: 0 },
    DEFAULT_LIFT,
    game.balls,
  )
  game.start(shot.angle, (power ?? shot.power) / 100, cue.spin, (cue.lift * Math.PI) / 180)
  expect(game.moving).toBe(true)
  for (let i = 0; i < 7200 && game.moving; i++) game.advance(() => {})
  expect(game.moving).toBe(false)
}
describe('电脑对手', () => {
  for (const level of ['easy', 'normal', 'hard'] as const) {
    function position() {
      const g = new Match()
      g.bot = level
      g.reset(9, false, true)
      g.opening = false
      g.balls = [ball(0, -0.2, 0.15), ball(1, 0.18, 0), ball(9, -0.47, 0.52)]
      return g
    }
    it(level + ' 预判母球跟进中袋，减力完成切球且不改变待击球局', () => {
      const strong = position()
      play(strong, 23)
      expect(strong.shot.pots).toContain(0)
      const g = position()
      const before = structuredClone({ ...g })
      const shot = planShot(g, () => 0.5)
      expect({ ...g }).toEqual(before)
      expect(shot.power).toBeLessThan(23)
      play(g)
      expect(g.shot.pots).toEqual([1])
      expect(g.turn).toBe(1)
      expect(g.hand).toBe('')
    })
    it(level + ' 九号球封住直线时选择一库解球并合法首碰', () => {
      const g = position()
      g.balls = [ball(0, 0.12, 0.45), ball(1, 0.04, -0.55), ball(9, 0.08, -0.05)]
      const { angle } = planShot(g, () => 0.5)
      const first = trace(g.balls[0], { x: Math.sin(angle), z: -Math.cos(angle) }, g.balls, g.table)
      expect(first.id).toBe(-1)
      play(g)
      expect(g.shot.first).toBe(1)
      expect(g.hand).toBe('')
    })
  }
  it.each(['easy', 'normal'] as const)('%s 可以瞄准较薄的中袋切球', (level) => {
    const g = new Match()
    g.bot = level
    g.reset(9, false, true)
    g.opening = false
    g.balls = [ball(0, -0.2, 0.42), ball(9, -0.4, 0.36), ball(1, 0.17, 0)]
    play(g)
    expect(g.shot.pots).toEqual([1])
    expect(g.turn).toBe(1)
  })
  it.each([8, 9, 'chase'] as const)('%s 电脑处理自由球后能通过正常物理击球获胜', (mode) => {
    const game = new Match()
    game.bot = 'hard'
    game.reset(mode, false, true)
    game.opening = false
    game.hand = 'any'
    game.balls = [ball(0, 0, 0.7), ball(mode === 8 ? 8 : 9, 0.29, 0)]
    game.balls[0].down = 1
    expect(game.computerTurn).toBe(true)
    play(game)
    expect(game.winner).toBe(1)
    expect(game.computerTurn).toBe(false)
    expect(game.shot.pots).toContain(mode === 8 ? 8 : 9)
  })
  it('困难人机能切入中袋，先打小号而非更近的九号', () => {
    const g = new Match()
    g.bot = 'hard'
    g.reset(9, false, true)
    g.opening = false
    g.balls = [ball(0, -0.26, 0.18), ball(9, -0.4, 0.36), ball(1, 0.17, 0)]
    play(g)
    expect(g.shot.first).toBe(1)
    expect(g.shot.pots).toContain(1)
    expect(g.turn).toBe(1)
  })
  it('难度改变误差，电脑可处理选择权与线后自由球', () => {
    const g = new Match()
    g.bot = 'easy'
    g.reset(8, false, true)
    g.opening = false
    g.hand = 'head'
    g.choice = 'break'
    prepareTurn(g)
    expect(g.choice).toBe('')
    expect(g.hand).toBe('')
    expect(g.balls[0].z).toBeGreaterThan(0.635)
    g.balls = [ball(0, -0.25, 0), ball(8, 0.25, 0)]
    const easy = planShot(g, () => 0.99)
    g.bot = 'hard'
    const hard = planShot(g, () => 0.99)
    expect(Math.abs(hard.angle - Math.PI / 2)).toBeLessThan(Math.abs(easy.angle - Math.PI / 2))
  })
})
