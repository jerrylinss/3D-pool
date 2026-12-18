import { defaultChase, type Chase, type Match } from '../src/game'
import type { GameMode, Point } from '../src/model'

export type RoomRules = { mode: GameMode; seconds: number; rounds: number; chase: Chase }
export const defaultRules: RoomRules = { mode: 8, seconds: 0, rounds: 0, chase: defaultChase }
export const quickLines = [
  '你好菜啊',
  '好球！',
  '这也能进？',
  '承让了',
  '稳住，别慌',
  '再来一局！',
] as const
export type Aim = {
  revision: number
  angle: number
  spin: Point
  lift: number
  back: number
  locked: boolean
  placement: Point | null
}
export const seriesOver = (s: State) =>
  !!s.match && s.match.winner >= 0 && s.rules.rounds > 0 && s.round >= s.rules.rounds

export const guides = ['专业 · 关闭', '标准 · 短线', '新手 · 长线'] as const
export type Guide = 0 | 1 | 2
export type Seat = 0 | 1
export type Ticket = { id: string; token: string; seat: Seat; invite?: string }
export type Entry =
  | { type: 'create'; guide: Guide; rules?: RoomRules }
  | { type: 'join'; id: string; invite: string }
  | { type: 'resume'; id: string; token: string }

export type Action =
  | { type: 'ready'; guide: Guide }
  | { type: 'head' | 'accept' | 'free' | 'rebreak' | 'passBreak' | 'togglePush' | 'pass' }
  | { type: 'place'; point: Point }
  | { type: 'strike'; angle: number; power: number; spin: Point; lift: number }

export function snapshot(g: Match) {
  const {
    mode,
    chase,
    run,
    push,
    canPush,
    score,
    turn,
    breaker,
    fouls,
    groups,
    opening,
    choice,
    hand,
    moving,
    winner,
    message,
    balls,
    shot,
    targets,
  } = g
  return {
    mode,
    chase,
    run,
    push,
    canPush,
    score,
    turn,
    breaker,
    fouls,
    groups,
    opening,
    choice,
    hand,
    moving,
    winner,
    message,
    balls,
    targets,
    shot: { ...shot, rails: [...shot.rails], cross: [...shot.cross] },
  }
}
export function restore(g: Match, data: ReturnType<typeof snapshot>) {
  Object.assign(g, data, {
    shot: { ...data.shot, rails: new Set(data.shot.rails), cross: new Set(data.shot.cross) },
  })
}
export type State = {
  rules: RoomRules
  round: number
  remaining: number
  id: string
  revision: number
  guide: Guide
  ready: boolean[]
  present: boolean[]
  joined: boolean
  match: ReturnType<typeof snapshot> | null
  stroke: { angle: number; power: number } | null
}
