import { describe, expect, it } from 'vitest'
import { Match, breakRails } from '../src/game'
import { D, R, X, Z, rack, chaseCounts, type ChaseCount } from '../src/model'

function chase(count: ChaseCount = 4) {
  const game = new Match()
  game.chase.count = count
  game.wide = true
  game.reset('chase', false, false, () => 0.5)
  return game
}

function visit(game: Match, first: number, ...pots: number[]) {
  if (game.hand) expect(game.place({ x: 0, z: 0.9 })).toBe(true)
  game.start(0, 0.4, { x: 0, z: 0 }, 0)
  expect(game.moving).toBe(true)
  Object.assign(game.shot, { first, pots, hitRail: true, rails: new Set([1, 2, 3, 9]) })
  for (const b of game.balls) if (pots.includes(b.id)) b.down = 1
  game.moving = false
  game.resolve()
}

describe('中式追分', () => {
  it.each(chaseCounts)('%i 球摆位紧贴无重叠，开球首碰 1 号', (count) => {
    const g = chase(count)
    expect(g.table).toBe('wide')
    expect(g.legal()).toEqual([1])
    const targets = rack('chase', count).slice(1)
    expect(targets.map((b) => b.id).sort()).toEqual([
      ...Array.from({ length: count - 1 }, (_, i) => i + 1),
      9,
    ])
    const nine = targets.find((b) => b.id === 9)!
    expect(nine.x).toBe(0)
    expect(nine.z).toBeCloseTo(-X, 10)
    if (count === 9) expect(targets).toEqual(rack(9).slice(1))
    else {
      expect(targets.filter((b) => b.z > nine.z).map((b) => b.id)).toEqual([1, 2, 3])
      expect(targets.filter((b) => b.z === nine.z).map((b) => b.id)).toEqual(
        count < 6 ? [9] : [4, 9, 5],
      )
      const tail = targets.filter((b) => b.z < nine.z)
      if (count === 5 || count === 7) {
        expect(tail).toHaveLength(1)
        expect(tail[0]).toMatchObject({ id: count - 1, x: 0 })
        expect(nine.z - tail[0].z).toBeCloseTo(D, 10)
      } else expect(tail).toHaveLength(0)
    }
    for (const b of targets) {
      expect(Math.abs(b.x)).toBeLessThan(X - R)
      expect(Math.abs(b.z)).toBeLessThan(Z - R)
      const nearest = Math.min(
        ...targets.filter((t) => t !== b).map((t) => Math.hypot(t.x - b.x, t.z - b.z)),
      )
      expect(nearest).toBeCloseTo(D, 8)
    }
    g.start(0, 0.83, { x: 0, z: 0 }, 0)
    for (let i = 0; i < 7200 && g.moving; i++) g.advance(() => {})
    expect(g.moving).toBe(false)
    expect(g.shot.first).toBe(1)
    expect(g.shot.pots.length || g.shot.rails.size >= breakRails(count)).toBeTruthy()
  })
  it('开球后连续清台按自定义大金计分，下一局保留设置和积分并轮换开球', () => {
    const g = chase()
    g.chase.big = 15
    g.bot = 'hard'
    visit(g, 1, 1)
    visit(g, 2, 2, 3)
    visit(g, 9, 9)
    expect(g.message).toContain('大金')
    expect(g.score).toEqual([15, 0])
    g.reset('chase', false, true)
    expect(g.score).toEqual([15, 0])
    expect(g.computerTurn).toBe(true)
    expect(g.chase.big).toBe(15)
    expect(g.balls).toHaveLength(5)
    expect(g.fouls).toEqual([0, 0])
  })
  it('黄金9 单独计分，仅限合法开球，下一局保留分值', () => {
    const g = chase()
    g.chase.golden = 18
    visit(g, 1, 9, 2)
    expect(g.score).toEqual([18, 0])
    expect(g.message).toContain('黄金9')
    g.reset('chase', false, true)
    expect(g.chase.golden).toBe(18)
    visit(g, 1, 9, 0)
    expect(g.score).toEqual([19, 0])
    expect(g.balls.find((b) => b.id === 9)?.down).toBe(0)
    expect(g.winner).toBe(-1)
  })
  it('开球连续进攻中传九仍算小金', () => {
    const g = chase()
    g.chase.golden = 18
    visit(g, 1, 1)
    visit(g, 2, 9)
    expect(g.score).toEqual([7, 0])
    expect(g.message).toContain('小金')
  })
  it('接手有 1 和 9，清台算小金，提前进九只算普胜', () => {
    const g = chase()
    visit(g, 1)
    visit(g, 1, 1, 2, 3)
    visit(g, 9, 9)
    expect(g.score).toEqual([0, 7])
    const other = chase()
    visit(other, 1)
    visit(other, 1, 9)
    expect(other.score).toEqual([0, 4])
  })
  it('开球已进一号，换手后清台为普胜', () => {
    const g = chase()
    visit(g, 1, 1)
    visit(g, 2)
    visit(g, 2, 2, 3)
    visit(g, 9, 9)
    expect(g.score).toEqual([0, 4])
  })
  it('犯规进九复位，第三次累计犯规只计双倍罚分', () => {
    const g = chase()
    g.chase.foul = 3
    visit(g, 1, 0, 9)
    expect(g.hand).toBe('any')
    expect(g.balls.find((b) => b.id === 9)?.down).toBe(0)
    visit(g, 1)
    visit(g, 1)
    visit(g, 1)
    visit(g, 2)
    visit(g, 1)
    visit(g, 3)
    expect(g.score).toEqual([0, 12])
    expect(g.winner).toBe(1)
  })
  it('开球未进且碰库不足交出自由球，练习时免除判罚', () => {
    const g = chase()
    g.start(0, 0.01, { x: 0, z: 0 }, 0)
    g.moving = false
    g.resolve()
    expect(g.hand).toBe('any')
    expect(g.score).toEqual([0, 1])
    g.reset('chase', true)
    visit(g, 3, 9)
    expect(g.legal()).toEqual([1, 2, 3])
    expect(g.score).toEqual([0, 0])
    expect(g.winner).toBe(-1)
  })
})
