import { expect, it } from 'vitest'
import { Match } from '../src/game'
import { D, R } from '../src/model'

it('单球试杆平杆正碰时，中杆在台呢上获得前旋，略低打点可以定杆', () => {
  function straight(power: number, top: number) {
    const g = new Match()
    g.reset(8, true)
    g.startTest()
    // Keep the original white: the drill replaces both balls on settlement.
    const [white, target] = g.balls
    const contact = target.x - D
    g.start(Math.PI / 2, power, { x: 0, z: top }, 0)
    if (top === 0) expect(Math.abs(white.wz)).toBe(0)
    let roll = 0
    for (let i = 0; i < 6000 && g.moving; i++) {
      if (!g.shot.first) roll = -white.wz * R
      g.advance(() => {})
    }
    expect(g.moving).toBe(false)
    expect(g.shot.first).toBe(1)
    expect(g.shot.pots).toEqual([1])
    return { roll, travel: white.x - contact }
  }
  const soft = straight(0.3, 0)
  const firm = straight(0.4, 0)
  expect(soft.roll).toBeGreaterThan(firm.roll)
  expect(firm.roll).toBeGreaterThan(0)
  expect(soft.travel).toBeGreaterThan(firm.travel)
  expect(firm.travel).toBeGreaterThan(0)
  expect(Math.abs(straight(0.4, -0.25).travel)).toBeLessThan(0.005)
  expect(straight(0.4, -0.4).travel).toBeLessThan(0)
})

it.each([8, 9, 'chase'] as const)('%s 单球试杆一直复位，退出恢复原球局', (mode) => {
  const g = new Match()
  g.reset(mode, true)
  const original = g.balls
  original[2].down = 1
  expect(g.startTest()).toBe(true)
  expect(g.startTest()).toBe(false)
  expect(g.opening).toBe(false)
  const initial = g.balls.map((b) => ({ ...b }))
  expect(initial.map((b) => b.id)).toEqual([0, 1])
  for (const power of [0.5, 0.02, 1]) {
    g.start(Math.PI / 2, power, { x: 0, z: 0 }, Math.PI / 45)
    for (let i = 0; i < 6000 && g.moving; i++) g.advance(() => {})
    if (power > 0.1) expect(g.shot.pots).toContain(1)
    expect(g.moving).toBe(false)
    expect(g.balls).toEqual(initial)
    expect(g.winner).toBe(-1)
    expect(g.hand).toBe('')
  }
  g.start(0, 0.6, { x: 0, z: 0 }, 0)
  g.resetTest()
  expect(g.balls).toEqual(initial)
  g.leaveTest()
  expect(g.balls).toBe(original)
  expect(g.balls[2].down).toBe(1)
  expect(g.opening).toBe(true)
  expect(g.testing).toBe(false)
})
it('对战不能切入单球，练习切换新局会清除试杆状态', () => {
  const g = new Match()
  expect(g.startTest()).toBe(false)
  g.reset(8, true)
  g.startTest()
  g.reset(9, false)
  g.leaveTest()
  expect(g.testing).toBe(false)
  expect(g.balls).toHaveLength(10)
})
