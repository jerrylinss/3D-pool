import {
  X,
  Z,
  D,
  R,
  rack,
  ball,
  type ChaseCount,
  type GameMode,
  type Table,
  type Point,
} from './model'
import { events, strike, step, type Sound } from './physics'

export const group = (id: number) => (id === 8 ? 0 : id > 8 ? 2 : 1)
export const player = (p: number) => '玩家' + (p ? '二' : '一')
export type Difficulty = 'easy' | 'normal' | 'hard'
export const defaultChase = {
  count: 9 as ChaseCount,
  big: 10,
  golden: 7,
  small: 7,
  normal: 4,
  foul: 1,
}
export type Chase = typeof defaultChase
export type Setup = {
  mode: GameMode
  opponent: 'local' | 'bot' | 'practice'
  difficulty: Difficulty
  chase: Chase
}

export function breakRails(count: number) {
  return count === 9 ? 4 : Math.ceil(count / 3)
}

export class Match {
  mode: GameMode = 8
  chase = { ...defaultChase }
  run: 'break' | 'one' | 'other' = 'break'
  bot: Difficulty | null = null
  get table(): Table {
    return this.mode === 9 ? 9 : 8
  }
  get computerTurn() {
    return !!this.bot && this.turn === 1 && this.winner < 0
  }
  get rotation() {
    return this.mode !== 8
  }
  practice = false
  private savedPractice: Pick<Match, 'balls' | 'opening' | 'shot' | 'targets' | 'message'> | null =
    null
  get testing() {
    return !!this.savedPractice
  }
  startTest() {
    if (!this.practice || this.testing || this.moving || this.hand || this.winner >= 0) return false
    const { balls, opening, shot, targets, message } = this
    this.savedPractice = { balls, opening, shot, targets, message }
    this.opening = false
    this.message = ''
    this.shot = events()
    this.resetTest()
    return true
  }
  resetTest() {
    if (!this.testing) return
    // A repeatable straight shot into the right side pocket.
    this.balls = [ball(0, -0.38, 0), ball(1, 0.18, 0)]
    this.moving = false
  }
  leaveTest() {
    if (!this.savedPractice) return
    Object.assign(this, this.savedPractice)
    this.savedPractice = null
    this.moving = false
  }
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
  reset(mode: GameMode, practice: boolean, next = false, random = Math.random) {
    const score = next ? this.score : [0, 0],
      turn = next ? 1 - this.breaker : 0
    Object.assign(this, new Match(), {
      mode,
      practice,
      score,
      turn,
      breaker: turn,
      chase: { ...this.chase },
      bot: practice ? null : this.bot,
      balls: rack(mode, this.chase.count, random),
    })
  }
  legal(p = this.turn) {
    const left = this.balls
      .filter((b) => b.id && !b.down)
      .map((b) => b.id)
      .sort((a, b) => a - b)
    if (this.practice || this.push) return left
    if (this.rotation) return left.slice(0, 1)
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
    if (this.moving && !step(this.balls, this.table, this.shot, hit)) {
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
  win(p: number, why: string, points = 1) {
    this.winner = p
    this.score[p] += points
    this.message = why
  }
  // Track the start of each uninterrupted visit, not just the last shot.
  private resolveChase(open: boolean, made: number[], foul: string) {
    const p = this.turn,
      other = 1 - p,
      rules = this.chase
    if (foul) {
      if (made.includes(9)) this.respot(9)
      const third = ++this.fouls[p] === 3
      const penalty = rules.foul * (third ? 2 : 1)
      if (third) return this.win(other, '本局累计三次犯规 · +' + penalty + ' 分', penalty)
      this.score[other] += penalty
      this.hand = 'any'
      this.message = foul + ' · 对手 +' + penalty + ' 分'
    } else if (made.includes(9)) {
      if (open) return this.win(p, '黄金9 · +' + rules.golden + ' 分', rules.golden)
      const finishedInOrder = this.targets[0] === 9
      const big = this.run === 'break' && finishedInOrder
      const small = this.run === 'break' || (this.run === 'one' && finishedInOrder)
      const points = big ? rules.big : small ? rules.small : rules.normal
      const kind = big ? '大金' : small ? '小金' : '普胜'
      return this.win(p, kind + ' · +' + points + ' 分', points)
    } else if (made.length) return
    this.turn = other
    this.run = this.balls.some((b) => b.id === 1 && !b.down) ? 'one' : 'other'
  }

  timeout() {
    if (this.moving || this.winner >= 0 || this.practice) return
    const open = this.opening
    this.opening = this.canPush = this.push = false
    this.choice = ''
    this.hand = ''
    this.shot = events()
    this.targets = []
    if (this.mode === 'chase') return this.resolveChase(open, [], '出杆超时')
    if (this.mode === 9 && ++this.fouls[this.turn] === 3)
      return this.win(1 - this.turn, '出杆超时 · 连续三次犯规')
    this.turn = 1 - this.turn
    this.hand = open && this.mode === 8 ? 'head' : 'any'
    this.message = '出杆超时 · 犯规'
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
    if (this.testing) {
      this.resetTest()
      return
    }
    if (this.practice) {
      if (scratch) this.hand = 'any'
      if (this.balls.slice(1).every((b) => b.down)) this.win(0, '清台完成')
      return
    }
    const chase = this.mode === 'chase'
    const minimum = chase ? breakRails(this.chase.count) : 4
    const weak = open && !made.length && rails.size < minimum
    const foul = scratch
      ? '母球落袋'
      : weak
        ? '开球未进球且不足' + (minimum === 4 ? '四' : minimum) + '颗球碰库'
        : this.push
          ? ''
          : !first
            ? '未碰到目标球'
            : !this.targets.includes(first)
              ? '首碰球不合法'
              : !hitRail && !made.length
                ? '碰球后未进球或碰库'
                : ''
    if (chase) return this.resolveChase(open, made, foul)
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
