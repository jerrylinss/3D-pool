import { describe, it, expect } from 'vitest'
import {
  cuePosition,
  cueSections,
  resolveCue,
  railDistance,
  bandRadius,
  cueBands,
} from '../src/cue'
import { X, Z, R, D, spec, geometry, clamp, ball, type Mode } from '../src/model'
import { REST_GAP, MAX_DRAW_LENGTH } from '../src/stroke'
import { strike } from '../src/physics'

describe('球杆与库边的体积碰撞', () => {
  it('零仰角时跨库仍保持水平，中杆不产生高杆旋转', () => {
    const center = { x: 0, z: 0 }
    const level = resolveCue(8, { x: 0, z: -0.9 }, 0, center, 0)
    expect(level.lift).toBe(0)
    expect(level.contact.y).toBeCloseTo(R)
    expect(level.adjusted).toBe(false)
    const white = ball(0, 0, X)
    const cleared = resolveCue(8, white, 0, center, 0)
    expect(cleared.lift).toBe(0)
    expect(cleared.spin).toEqual(center)
    strike(white, 0, 0.5, 0, cleared.spin.z, (cleared.lift * Math.PI) / 180)
    expect(Math.hypot(white.wx, white.wz)).toBe(0)
  })
  it('桌面中央不影响正常打点，贴库时修正，转向后恢复用户选择', () => {
    const chosen = { x: 0, z: -0.7 },
      white = { x: 0.2, z: Z - R }
    const free = resolveCue(8, { x: 0, z: 0 }, 0, chosen, 4)
    expect(free.adjusted).toBe(false)
    expect(free.spin).toEqual(chosen)
    const frozen = resolveCue(8, white, 0, chosen, 4)
    expect(frozen.adjusted).toBe(true)
    expect(frozen.spin.z).toBeGreaterThan(0)
    expect(frozen.lift).toBe(4)
    const b = ball(0, white.x, white.z)
    strike(b, 0, 0.4, frozen.spin.x, frozen.spin.z, (frozen.lift * Math.PI) / 180)
    expect(b.wx).toBeLessThan(0)
    const away = resolveCue(8, white, Math.PI, chosen, 4)
    expect(away.spin).toEqual({ x: 0, z: -0.7 })
    expect(away.lift).toBe(4)
  })
  it('与库边平行时杆身侧面也可触库，袋口后沿和橡胶鼻线分开检测', () => {
    const back = { x: 1, z: 0 }
    const rail = railDistance(8, { x: X - 0.1, z: 0.3 }, back)
    const pocket = railDistance(8, { x: X - 0.1, z: 0 }, back)
    expect(rail).toBeLessThan(0.1)
    expect(pocket).toBeGreaterThan(0.16)
    expect(railDistance(8, { x: X - 0.008, z: -0.6 }, { x: 0, z: 1 })).toBeLessThan(0.2)
  })
  for (const mode of [8, 9] as Mode[])
    it(mode + ' 球桌主动抬杆时四边贴库和斜向全行程不穿库，触点位于球面', () => {
      let minimum = Infinity
      const { rails, pockets } = geometry(mode)
      // Sample against actual cushion segments and the pocket backs. The area
      // outside the rectangular playing field also includes the open throats.
      function touchesRail(x: number, z: number, r: number) {
        if (x + r < X && z + r < Z) return false
        for (const rail of rails)
          for (let i = 1; i < rail.length; i++) {
            const a = rail[i - 1],
              b = rail[i]
            const dx = b.x - a.x,
              dz = b.z - a.z
            const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1)
            if ((x - a.x - dx * t) ** 2 + (z - a.z - dz * t) ** 2 <= r * r) return true
          }
        return pockets.some((p) => {
          const dx = x - p.x,
            dz = z - p.z
          return (
            dx * Math.sign(p.x) + dz * Math.sign(p.z) >= 0 &&
            Math.abs(Math.hypot(dx, dz) - p.r) <= r
          )
        })
      }
      const profile = [
        ...cueSections,
        ...cueBands.map((s) => [s, s + 0.005, bandRadius(s), bandRadius(s)] as const),
      ]
      for (const [x, z, angle] of [
        [X - R, 0.4, -Math.PI / 2],
        [R - X, 0.5, Math.PI / 2],
        [0, Z - R, 0],
        [0.1, R - Z, Math.PI],
        [X - R, Z - R, -Math.PI / 4],
      ]) {
        for (const delta of [-0.95, -0.45, 0, 0.45, 0.95])
          for (const gap of [0, 0.01, 0.07, 0.18]) {
            const white = { x: x * (1 - gap / X), z: z * (1 - gap / Z) }
            for (const requested of [
              { x: 0, z: -1 },
              { x: 1, z: 0 },
              { x: 0, z: 0 },
              { x: -0.6, z: 0.8 },
            ]) {
              const p = resolveCue(mode, white, angle + delta, requested, 30)
              expect(p.lift).toBe(30)
              expect(Math.hypot(p.spin.x, p.spin.z)).toBeLessThanOrEqual(1.000001)
              const contact = cuePosition(p, -REST_GAP)
              expect(
                Math.hypot(contact.x - white.x, contact.y - R, contact.z - white.z),
              ).toBeCloseTo(R, 8)
              for (const draw of [-REST_GAP, 0, 0.1, MAX_DRAW_LENGTH]) {
                const tip = cuePosition(p, draw)
                for (const [a, b, r1, r2] of profile) {
                  for (let i = 0; i <= 50; i++) {
                    const s = a + ((b - a) * i) / 50,
                      r = r1 + ((r2 - r1) * i) / 50
                    const cx = Math.abs(tip.x + p.back.x * s * p.cos),
                      cz = Math.abs(tip.z + p.back.z * s * p.cos)
                    const clearance = tip.y + s * p.sin - r - spec[mode].height
                    if (clearance < minimum && touchesRail(cx, cz, r)) minimum = clearance
                  }
                }
              }
            }
          }
      }
      expect(minimum).toBeLessThan(0.01)
      expect(minimum).toBeGreaterThanOrEqual(0)
    })
  it('忽略击球前方、已落袋和杆身之外的球', () => {
    const white = ball(0, 0, 0)
    const balls = [
      white,
      ball(3, 0, -2 * R),
      ball(6, 0, 3 * D + 0.0001),
      { ...ball(9, 0, 2 * R), down: 1 },
      ball(2, 0.09, 0.1),
    ]
    const requested = { x: 0, z: 0 }
    expect(resolveCue(8, white, 0, requested, 4, balls)).toEqual(
      resolveCue(8, white, 0, requested, 4),
    )
  })
  it('只抬高到足以越过后方目标球，转开后恢复低杆', () => {
    const white = ball(0, 0, 0)
    const balls = [white, ball(12, 0, 3 * D), ball(4, 0, -0.35)]
    const requested = { x: 0, z: -0.5 }
    const pose = resolveCue(8, white, 0, requested, 4, balls)
    expect(pose.blocker).toBe(12)
    expect(pose.lift).toBeGreaterThan(4)
    const next = resolveCue(8, white, Math.PI / 2, requested, 4, balls)
    expect(next.blocker).toBe(0)
    expect(next.spin).toEqual(requested)
    expect(next.lift).toBe(4)
  })
  it.each([0, 4, 45, 89])('贴库选点时保持 %i°，皮头沿同一杆轴移动', (lift) => {
    const white = ball(0, 0.2, Z - R)
    for (const point of [
      { x: 0, z: -1 },
      { x: 1, z: 0 },
      { x: 0, z: 0 },
    ]) {
      const pose = resolveCue(8, white, 0, point, lift)
      expect(pose.lift).toBe(lift)
      expect(pose.blocker).toBe(0)
      expect(Math.hypot(pose.spin.x, pose.spin.z)).toBeLessThanOrEqual(1.000001)
      const contact = pose.contact
      expect(Math.hypot(contact.x - white.x, contact.y - R, contact.z - white.z)).toBeCloseTo(R, 8)
      const drawn = cuePosition(pose, MAX_DRAW_LENGTH)
      expect((Math.atan2(drawn.y - contact.y, drawn.z - contact.z) * 180) / Math.PI).toBeCloseTo(
        lift,
        8,
      )
      if (!lift) expect(pose.spin.z).toBeGreaterThan(0)
    }
  })
  it('手动扎杆时后方贴球不降低仰角，低杆避球保留打点', () => {
    const white = ball(0, 0, 0),
      balls = [white, ball(2, 0, D)]
    const low = { x: 0, z: -1 }
    const auto = resolveCue(8, white, 0, low, 0, balls)
    expect(auto.lift).toBeGreaterThan(45)
    expect(auto.spin.z).toBeCloseTo(-1)
    const steep = resolveCue(8, white, 0, low, 89, balls)
    expect(steep.lift).toBe(89)
    expect(steep.adjusted).toBe(false)
  })
  it('贴球、斜向与多球同时阻挡时，整个行程均能避让', () => {
    let minimum = Infinity
    for (const angle of [0, 0.6, 2.1, 4.5]) {
      const white = ball(0, 0, 0)
      for (const across of [-0.027, -0.015, 0, 0.011, 0.026]) {
        const along = Math.sqrt((2 * R) ** 2 - across ** 2)
        const balls = [
          white,
          ball(
            6,
            -Math.sin(angle) * along + across * Math.cos(angle),
            Math.cos(angle) * along + across * Math.sin(angle),
          ),
          ball(9, -Math.sin(angle) * 0.12, Math.cos(angle) * 0.12),
        ]
        for (const requested of [
          { x: 0, z: -1 },
          { x: 1, z: 0 },
          { x: -0.8, z: -0.6 },
          { x: 0, z: 0 },
        ]) {
          const pose = resolveCue(8, white, angle, requested, 4, balls)
          expect(pose.blocker).toBeTruthy()
          expect(Math.hypot(pose.spin.x, pose.spin.z)).toBeLessThanOrEqual(1.000001)
          for (const draw of [-REST_GAP, 0, 0.04, 0.08, MAX_DRAW_LENGTH]) {
            const tip = cuePosition(pose, draw)
            for (const [a, b, r1, r2] of cueSections) {
              for (let i = 0; i <= 128; i++) {
                const s = a + ((b - a) * i) / 128,
                  r = r1 + ((r2 - r1) * i) / 128
                for (const obstacle of balls.slice(1)) {
                  const distance = Math.hypot(
                    tip.x + pose.back.x * s * pose.cos - obstacle.x,
                    tip.y + s * pose.sin - R,
                    tip.z + pose.back.z * s * pose.cos - obstacle.z,
                  )
                  minimum = Math.min(minimum, distance - r - R)
                }
              }
            }
          }
        }
      }
    }
    expect(minimum).toBeGreaterThan(0)
    expect(minimum).toBeLessThan(0.005)
  })
})
