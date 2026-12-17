import { X, Z, D, R, rack, ball, type Mode, type Point } from './model'
import { events, strike, step, type Sound } from './physics'

export const group = (id: number) => (id === 8 ? 0 : id > 8 ? 2 : 1)
export const player = (p: number) => '玩家' + (p ? '二' : '一')
export class Match {
  mode: Mode = 8
  practice = false
  score = [0, 0]
  turn = 0
  breaker = 0
  fouls = [0, 0]
  groups = [0, 0]
  opening = true
  push = false
  canPush = false
  choice: '' | 'push' | 'break' | 'illegal' = ''
  hand: '' | 'head' | 'any' = ''
  moving = false
  winner = -1
  message = ''
  balls = rack(8)
  shot = events()
  targets: number[] = []
  reset(mode: Mode, practice: boolean, next = false) {
    const score = next ? this.score : [0, 0],
      turn = next ? 1 - this.breaker : 0
    Object.assign(this, new Match(), {
      mode,
      practice,
      score,
      turn,
      breaker: turn,
      balls: rack(mode),
    })
  }
  legal(p = this.turn) {
    const left = this.balls
      .filter((b) => b.id && !b.down)
      .map((b) => b.id)
      .sort((a, b) => a - b)
    if (this.practice || this.push) return left
    if (this.mode === 9) return left.slice(0, 1)
    if (this.opening) return left
    const own = left.filter((n) => n !== 8 && (!this.groups[p] || group(n) === this.groups[p]))
    return own.length ? own : [8]
  }
  start(angle: number, power: number, spin: Point, lift: number) {
    if (this.moving || this.hand || this.winner >= 0 || this.choice) return
    this.targets = this.legal()
    this.shot = events()
    this.moving = true
    this.message = ''
    strike(this.balls[0], angle, power, spin.x, spin.z, lift)
  }
  advance(hit: Sound) {
    if (this.moving && !step(this.balls, this.mode, this.shot, hit)) {
      this.moving = false
      this.resolve()
    }
  }
  valid(pos: Point, id = 0) {
    return (
      Math.abs(pos.x) <= X - R &&
      Math.abs(pos.z) <= Z - R &&
      !(id === 0 && this.hand === 'head' && pos.z < X + 0.0001) &&
      !this.balls.some((b) => !b.down && b.id !== id && Math.hypot(b.x - pos.x, b.z - pos.z) < D)
    )
  }
  place(pos: Point) {
    if (!this.hand || !this.valid(pos)) return false
    this.balls[0] = ball(0, pos.x, pos.z)
    this.hand = ''
    this.message = ''
    return true
  }
  respot(id: number) {
    for (const sign of [-1, 1])
      for (let d = 0; d < Z + X; d += 0.001) {
        const p = { x: 0, z: -X + sign * d }
        if (this.valid(p, id)) {
          this.balls[this.balls.findIndex((b) => b.id === id)] = ball(id, 0, p.z)
          return
        }
      }
  }
  win(p: number, why: string) {
    this.winner = p
    this.score[p]++
    this.message = why
  }
  resolve() {
    const { first, rails, pots, hitRail, cross } = this.shot
    const p = this.turn,
      other = 1 - p,
      open = this.opening,
      nine = this.mode === 9
    this.opening = false
    const made = pots.filter((n) => n !== 0),
      scratch = pots.includes(0)
    if (this.practice) {
      if (scratch) this.hand = 'any'
      if (this.balls.slice(1).every((b) => b.down)) this.win(0, '清台完成')
      return
    }
    const weak = open && !made.length && rails.size < 4
    const foul = scratch
      ? '母球落袋'
      : weak
        ? '开球未进球且不足四颗球碰库'
        : this.push
          ? ''
          : !first
            ? '未碰到目标球'
            : !this.targets.includes(first)
              ? '首碰球不合法'
              : !hitRail && !made.length
                ? '碰球后未进球或碰库'
                : ''
    if (nine && made.includes(9)) {
      if (foul || this.push) this.respot(9)
      else return this.win(p, '合法打进 9 号球')
    }
    if (!nine && made.includes(8)) {
      if (open) this.respot(8)
      else if (foul || !this.targets.includes(8)) return this.win(other, foul || '提前打进黑八')
      else return this.win(p, '合法打进黑八')
    }
    const pushed = this.push
    this.push = false
    this.canPush = false
    if (foul) {
      if (nine && ++this.fouls[p] === 3) return this.win(other, '连续三次犯规')
      this.message = foul
      this.turn = other
      this.hand = open && !nine ? 'head' : 'any'
      if (weak && !nine) this.choice = 'break'
      return
    }
    this.fouls[p] = 0
    if (pushed) {
      this.turn = other
      this.choice = 'push'
      return
    }
    if (open && nine) {
      if (!made.length && cross.size < 3) {
        this.turn = other
        this.choice = 'illegal'
        return
      }
      this.canPush = true
    }
    if (nine || open) {
      if (!made.length) this.turn = other
      if (open && !nine && made.includes(8)) this.message = '开球进黑八，已复位'
      return
    }
    if (!this.groups[p] && made.some((n) => group(n) === group(first))) {
      this.groups[p] = group(first)
      this.groups[other] = 3 - group(first)
    }
    if (!made.some((n) => group(n) === this.groups[p])) this.turn = other
  }
}
