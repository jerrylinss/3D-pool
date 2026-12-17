import { describe, expect, it } from 'vitest'
import { ball, geometry, X, Z, spec } from '../src/model'
import { trace, events, step } from '../src/physics'

describe('中式圆弧袋口', () => {
  it.each([8, 'wide'] as const)('桌型 %s 六袋净宽与规格一致，九球沿用直切规格', (table) => {
    const { rails } = geometry(table)
    const [leftBottom, leftTop, bottom, rightBottom, rightTop, top] = rails
    function width(a: typeof top, b: typeof top) {
      return 1000 * Math.min(...a.flatMap((p) => b.map((q) => Math.hypot(p.x - q.x, p.z - q.z))))
    }
    for (const w of [
      width(leftBottom, leftTop),
      width(rightBottom, rightTop),
      width(leftBottom, bottom),
      width(rightBottom, bottom),
      width(leftTop, top),
      width(rightTop, top),
    ])
      expect(w).toBeCloseTo(table === 8 ? 85 : 96, 5)
    expect(spec[9].side).toBe(0.127)
    expect(spec[9].corner).toBe(0.115)
    expect(geometry(9).rails.every((chain) => chain.length === 4)).toBe(true)
  })
  it('切换宽袋时，瞄准和碰撞使用相同加宽轮廓', () => {
    for (const table of [8, 'wide'] as const) {
      const b = ball(1, X - 0.15, 0.021)
      const p = trace(b, { x: 1, z: 0 }, [], table)
      const hits: string[] = []
      b.vx = 1.2
      const shot = events()
      for (let i = 0; i < 100; i++) step([b], table, shot, (kind) => hits.push(kind))
      expect(p.id).toBe(table === 8 ? -1 : -2)
      expect(hits[0]).toBe(table === 8 ? 'rail' : 'pot')
    }
  })
  it('一步内先入落袋区域后接触袋角时按落袋处理', () => {
    for (const speed of [1.2, 3, 6]) {
      const b = ball(1, X - 0.15, 0.018)
      expect(trace(b, { x: 1, z: 0 }, [], 8).id).toBe(-2)
      const hits: string[] = []
      b.vx = speed
      const shot = events()
      for (let i = 0; i < 100; i++) step([b], 8, shot, (kind) => hits.push(kind))
      expect(hits).toEqual(['pot'])
      expect(shot.pots).toEqual([1])
    }
  })
  it.each([8, 'wide'] as const)(
    '桌型 %s 两个中袋的四个圆角均沿 38 mm 半径过渡到直库边',
    (table) => {
      const radius = 0.038
      const center = spec[table].side / 2 + radius
      const sides = geometry(table).rails.filter((rail) => Math.abs(rail[0].x) > X)
      expect(sides).toHaveLength(4)
      for (const rail of sides) {
        const arc = rail.slice(1).filter((p) => Math.abs(p.z) < 0.1)
        expect(arc.length).toBeGreaterThan(2)
        for (const p of arc) {
          const dx = Math.abs(p.x) - X - radius
          expect(Math.hypot(dx, Math.abs(p.z) - center)).toBeCloseTo(radius, 8)
        }
        expect(Math.abs(arc.at(-1)!.z)).toBeCloseTo(center, 8)
      }
    },
  )
  for (const corner of [true, false])
    it((corner ? '角袋' : '中袋') + '直进、擦边入袋、撞袋角弹出的预测与实际首触一致', () => {
      const angle = corner ? Math.PI / 4 : 0
      const dir = { x: Math.cos(angle), z: Math.sin(angle) }
      for (const offset of [0, corner ? 0.017 : 0.021, 0.03]) {
        const b = ball(
          1,
          X - 0.16 * dir.x + offset * dir.z,
          (corner ? Z : 0) - 0.16 * dir.z - offset * dir.x,
        )
        const p = trace(b, dir, [], 8)
        b.vx = 2 * dir.x
        b.vz = 2 * dir.z
        const e = events()
        const hits: string[] = []
        for (let i = 0; i < 90; i++) step([b], 8, e, (kind) => hits.push(kind))
        expect(p.id).toBe(offset === 0 ? -2 : -1)
        expect(hits[0]).toBe(offset === 0 ? 'pot' : 'rail')
        expect(e.pots).toEqual(offset === 0.03 ? [] : [1])
        if (offset === 0.03) expect(b.vx * dir.x + b.vz * dir.z).toBeLessThan(0)
      }
    })
})
