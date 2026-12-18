import { describe, it, expect } from 'vitest'
import { strikePower } from '../src/stroke'
import { Match } from '../src/game'
import { ball, rack, X, Z, D, R, type Mode } from '../src/model'
import { step, strike, trace, events, STEP } from '../src/physics'

function start(mode: Mode = 8, opening = false) {
  const g = new Match()
  g.reset(mode, false, false, () => 0.5)
  g.opening = opening
  g.start(0, 0.75, { x: 0, z: 0 }, 0)
  return g
}
function finish(g: Match, first: number, pots: number[], rail = true) {
  Object.assign(g.shot, { first, pots, hitRail: rail })
  g.balls.forEach((b) => {
    if (pots.includes(b.id)) b.down = 1
  })
  g.moving = false
  g.resolve()
}
function run(mode: Mode, power: number, angle: number, fps = 60) {
  const g = new Match()
  g.reset(mode, false, false, () => 0.5)
  g.start(angle, power, { x: 0, z: 0 }, 0.0698)
  let steps = 0,
    acc = 0
  while (g.moving && steps < 7200) {
    acc += 1 / fps
    while (acc >= STEP && g.moving) {
      g.advance(() => {})
      steps++
      acc -= STEP
    }
  }
  expect(g.moving).toBe(false)
  for (const b of g.balls)
    if (!b.down) {
      expect(Math.abs(b.x)).toBeLessThan(X + 0.05)
      expect(Math.abs(b.z)).toBeLessThan(Z + 0.05)
      for (const other of g.balls)
        if (!other.down && other !== b)
          expect(Math.hypot(b.x - other.x, b.z - other.z)).toBeGreaterThan(D - 0.0001)
    }
  return g
}
describe('桌面与动力学', () => {
  it('正确摆球和置球点', () => {
    for (const m of [8, 9] as const) {
      const bs = rack(m)
      expect(bs.length).toBe(m === 9 ? 10 : 16)
      expect(bs.find((b) => b.id === (m === 8 ? 1 : 9))!.z).toBe(-X)
      expect(trace(bs[0], { x: 0, z: -1 }, bs, m).id).toBe(1)
    }
  })
  it.each([8, 9, 'chase'] as const)(
    '%s 每局小幅随机平移和旋转，母球不动且球阵内部间距不变',
    (mode) => {
      const g = new Match()
      g.reset(mode, false, false, () => 0)
      const first = g.balls
      g.reset(mode, false, true, () => 0.99)
      expect(first[0]).toEqual(g.balls[0])
      expect(first[1].x).not.toBe(g.balls[1].x)
      const baseline = rack(mode)
      for (const balls of [first, g.balls]) {
        for (let i = 1; i < balls.length; i++) {
          const a = balls[i],
            b = baseline[i]
          expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.004)
          for (let j = 1; j < i; j++) {
            expect(Math.hypot(a.x - balls[j].x, a.z - balls[j].z)).toBeCloseTo(
              Math.hypot(b.x - baseline[j].x, b.z - baseline[j].z),
              10,
            )
          }
        }
      }
    },
  )
  it('高速开球无穿透，帧率对结果无影响', () => {
    for (const mode of [8, 9] as const) {
      const g = run(mode, 0.75, 0, 30)
      expect(g.shot.rails.size).toBeGreaterThanOrEqual(4)
      expect(g.shot.first).toBe(1)
      expect(run(mode, 0.75, 0, 144).balls).toEqual(g.balls)
      for (let k = -4; k <= 4; k++) run(mode, 1, k * 0.117)
    }
  })
  it('正撞两颗紧贴静球时对称传力，交换两球顺序不改变结果', () => {
    for (const reverse of [true, false]) {
      const a = ball(1, 0, 0)
      const b = ball(2, -R, -Math.sqrt(3) * R),
        c = ball(3, R, -Math.sqrt(3) * R)
      a.vz = -5
      step(reverse ? [a, b, c] : [a, c, b], 8, events())
      expect(b.vx).toBeLessThan(-1)
      expect(b.vx).toBeCloseTo(-c.vx, 8)
      expect(b.vz).toBeCloseTo(c.vz, 8)
      expect(a.vx).toBeCloseTo(0, 8)
      expect([a, b, c].reduce((sum, o) => sum + o.vx ** 2 + o.vz ** 2, 0)).toBeLessThan(25)
    }
  })
  it('触屏满杆能打散中式宽袋球阵，首碰 1 号且至少四颗目标球碰库', () => {
    const g = new Match()
    g.start(0, strikePower(100, true), { x: 0, z: 0 }, Math.PI / 45)
    expect(-g.balls[0].vz).toBeGreaterThan(10)
    for (let k = 0; k < 240; k++) g.advance(() => {})
    expect(g.shot.first).toBe(1)
    expect(g.shot.rails.size).toBeGreaterThanOrEqual(4)
    const scattered = g.balls.slice(1).filter((b) => b.down || Math.hypot(b.x, b.z + X) > 0.25)
    expect(scattered.length).toBeGreaterThanOrEqual(10)
  })
  it('高速擦边穿过极短的接触区间也能检测首碰', () => {
    const b = ball(0, D - 0.000001, 0.002),
      target = ball(2, 0, 0),
      e = events()
    b.vz = -9
    step([b, target], 8, e)
    expect(e.first).toBe(2)
    expect(target.vx).toBeLessThan(0)
  })
  it('正碰有效传递动量，保留高低杆走位差异', () => {
    const results = [-1, 0, 1].map((top) => {
      const a = ball(0, 0, 0),
        b = ball(1, 0, -D - 0.025)
      strike(a, 0, 0.36, 0, top, 0)
      const e = events()
      for (let i = 0; i < 60; i++) step([a, b], 8, e)
      expect(e.first).toBe(1)
      expect(b.vz).toBeLessThan(-1)
      return a.z
    })
    expect(results[0]).toBeGreaterThan(0.002)
    expect(Math.abs(results[1] + 0.025)).toBeLessThan(0.012)
    expect(results[2]).toBeLessThan(-0.055)
  })
  it.each([-1, 1])('高低杆 %i 平杆减弱，抬杆逐渐恢复，竖轴侧旋随水平速度变化', (top) => {
    const rotation = (degrees: number) => {
      const a = ball(0, 0, 0)
      strike(a, 0, 0.45, 0.3, 0.8 * top, (degrees * Math.PI) / 180)
      const speed = Math.hypot(a.vx, a.vz)
      expect((a.wy * R) / speed).toBeCloseTo(1.25 * 0.3, 8)
      // Project out the horizontal component of inclined side spin.
      const follow = (a.wx * a.vz - a.wz * a.vx) / speed
      const impulseSpeed = speed / Math.cos((degrees * Math.PI) / 180)
      return (follow * R) / impulseSpeed / (0.8 * top)
    }
    expect(rotation(0)).toBeCloseTo(1, 8)
    expect(rotation(5)).toBeCloseTo(rotation(0), 8)
    expect(rotation(12)).toBeGreaterThan(rotation(5))
    expect(rotation(12)).toBeLessThan(rotation(18))
    expect(rotation(18)).toBeCloseTo(1.25, 8)
    expect(rotation(26)).toBeCloseTo(rotation(18), 8)
  })
  it('相同力度和低杆打点下，平杆回拉距离比明显抬杆时短', () => {
    const draw = (degrees: number) => {
      const white = ball(0, 0, 0),
        target = ball(1, 0, -D - 0.12)
      strike(white, 0, 0.4, 0, -0.6, (degrees * Math.PI) / 180)
      const shot = events()
      for (let i = 0; i < 240; i++) step([white, target], 8, shot)
      expect(shot.first).toBe(1)
      return white.z + 0.12
    }
    const flat = draw(0),
      raised = draw(18)
    expect(flat).toBeGreaterThan(0)
    expect(draw(12)).toBeGreaterThan(flat)
    expect(raised).toBeGreaterThan(flat + 0.05)
  })
  it.each([65, 89])('%i° 扎杆左右塞走出对称弧线，中杆直行且能停稳', (degrees) => {
    function path(side: number) {
      const b = ball(0, 0, 0),
        shot = events()
      strike(b, 0, 0.32, side, 0, (degrees * Math.PI) / 180)
      const startX = b.vx
      for (let i = 0; i < 72; i++) step([b], 8, shot)
      const { x, z } = b
      if (side) expect(startX * b.vx).toBeLessThan(0)
      let frames = 0
      while (frames < 4800 && step([b], 8, shot)) frames++
      expect(frames).toBeLessThan(4800)
      return { x, z }
    }
    const left = path(-0.8),
      right = path(0.8)
    expect(right.x).toBeGreaterThan(0.03)
    expect(left.x).toBeCloseTo(-right.x, 8)
    expect(left.z).toBeCloseTo(right.z, 8)
    expect(path(0).x).toBe(0)
  })
  it('左右塞影响碰库反弹', () => {
    const out = [-1, 1].map((side) => {
      const b = ball(0, 0, -Z + 0.1)
      strike(b, 0, 0.35, side, 0, 0)
      const e = events()
      for (let i = 0; i < 12; i++) step([b], 8, e)
      expect(b.vz).toBeGreaterThan(0)
      return b.vx
    })
    expect(out[0] * out[1]).toBeLessThan(-0.01)
  })
  it('两种球桌六袋均可进球且只记一次', () => {
    for (const mode of [8, 9] as const)
      for (const x of [-1, 1])
        for (const z of [-1, 0, 1]) {
          const b = ball(1, x * (X - 0.25), z * (Z - 0.25))
          b.vx = 1.5 * x
          b.vz = 1.5 * z
          const e = events()
          for (let i = 0; i < 220; i++) step([b], mode, e)
          expect(e.pots).toEqual([1])
        }
  })
})
describe('八球', () => {
  it('开球进八号复位，仍为开放球局', () => {
    const g = start(8, true)
    finish(g, 1, [8])
    expect(g.groups).toEqual([0, 0])
    expect(g.balls.find((b) => b.id === 8)?.down).toBe(0)
  })
  it('非法开球提供选择', () => {
    const g = start(8, true)
    finish(g, 1, [])
    expect(g.choice).toBe('break')
    expect(g.turn).toBe(1)
  })
  it('开局按首碰与进球定色', () => {
    const g = start()
    finish(g, 1, [2])
    expect(g.groups).toEqual([1, 2])
    const h = start()
    finish(h, 1, [9])
    expect(h.groups).toEqual([0, 0])
    expect(h.turn).toBe(1)
  })
  it('提前打进八号判负，清完本组后进黑获胜', () => {
    const g = start()
    finish(g, 2, [8])
    expect(g.winner).toBe(1)
    const h = start()
    h.groups = [1, 2]
    h.targets = [8]
    finish(h, 8, [8])
    expect(h.winner).toBe(0)
  })
  it('空杆或未进球且未碰库判罚自由球', () => {
    for (const first of [0, 1]) {
      const g = start()
      finish(g, first, [], false)
      expect(g.hand).toBe('any')
    }
  })
})
describe('九球', () => {
  it('合法组合进九获胜', () => {
    const g = start(9)
    finish(g, 1, [9])
    expect(g.winner).toBe(0)
  })
  it('错误首碰或母球落袋后九号球复位', () => {
    const g = start(9)
    finish(g, 3, [9])
    expect(g.hand).toBe('any')
    expect(g.balls.find((b) => b.id === 9)?.down).toBe(0)
    const h = start(9)
    finish(h, 1, [9, 0])
    expect(h.winner).toBe(-1)
    expect(h.hand).toBe('any')
  })
  it('推杆后由对手选择，九号球复位', () => {
    const g = start(9)
    g.push = true
    finish(g, 2, [9])
    expect(g.choice).toBe('push')
    expect(g.turn).toBe(1)
  })
  it('连续三次犯规判负', () => {
    const g = start(9)
    g.fouls[0] = 2
    finish(g, 0, [])
    expect(g.winner).toBe(1)
  })
  it('摆球不允许压球或越界', () => {
    const g = start(9)
    finish(g, 0, [0])
    expect(g.place(g.balls[1])).toBe(false)
    expect(g.place({ x: X - R / 2, z: 0 })).toBe(false)
    expect(g.place({ x: 0, z: 0 })).toBe(true)
  })
})
