import { randomBytes, createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import type { Server as HttpServer } from 'node:http'
import { Server, type Socket } from 'socket.io'
import { Match } from '../src/game'
import { STEP } from '../src/physics'
import {
  snapshot,
  defaultRules,
  quickLines,
  type Aim,
  restore,
  type Entry,
  type Action,
  type State,
  type Ticket,
  type Seat,
} from '../shared/room'
import { play, validGuide, readRules, preview } from './match'

const secret = () => randomBytes(24).toString('hex')
const digest = (token: string) => createHash('sha256').update(token).digest('hex')
const validToken = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{48}$/.test(value)
const ttl = 24 * 60 * 60 * 1000
type RecordData = Omit<State, 'match' | 'present' | 'joined'> & {
  tokens: string[]
  invitation: string
  expires: number
  game: Match | null
}
type Room = RecordData & {
  players: (Socket | null)[]
  clock: number
  deadline: number
  chatAt: number[]
}

const remaining = (r: Room) => (r.deadline ? Math.max(0, r.deadline - Date.now()) : r.remaining)
function startTurn(r: Room) {
  r.remaining = r.game && r.game.winner < 0 && !r.game.moving ? r.rules.seconds * 1000 : 0
  r.deadline = r.remaining && r.players.every(Boolean) ? Date.now() + r.remaining : 0
}

function state(r: Room): State {
  return {
    rules: r.rules,
    round: r.round,
    remaining: remaining(r),
    id: r.id,
    revision: r.revision,
    guide: r.guide,
    ready: r.ready,
    present: r.players.map(Boolean),
    joined: r.tokens.length === 2,
    match: r.game ? snapshot(r.game) : null,
    stroke: r.stroke,
  }
}
function announce(r: Room) {
  const data = state(r)
  for (const player of r.players) player?.emit('state', data)
}
function advance(r: Room, steps: number) {
  const g = r.game!
  for (let i = 0; i < steps && g.moving; i++) g.advance(() => {})
  if (!g.moving) {
    r.revision++
    r.stroke = null
    startTurn(r)
  }
}

export function attachRooms(http: HttpServer, filename: string, origin: string) {
  const db = new DatabaseSync(filename)
  db.exec(
    'CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY, expires INTEGER NOT NULL, data TEXT NOT NULL)',
  )
  const write = db.prepare('INSERT OR REPLACE INTO rooms (id,expires,data) VALUES (?,?,?)')
  const remove = db.prepare('DELETE FROM rooms WHERE id=?')
  const rooms = new Map<string, Room>()
  function save(r: Room) {
    const { players, clock, game, chatAt, ...record } = r
    write.run(
      r.id,
      r.expires,
      JSON.stringify({ ...record, remaining: remaining(r), game: game ? snapshot(game) : null }),
    )
  }
  function expireTurn(r: Room) {
    if (!r.deadline || r.deadline > Date.now() || !r.game) return false
    r.game.timeout()
    r.revision++
    startTurn(r)
    save(r)
    announce(r)
    return true
  }
  db.prepare('DELETE FROM rooms WHERE expires <= ?').run(Date.now())
  for (const row of db.prepare('SELECT data FROM rooms').all()) {
    const data = JSON.parse(String(row.data))
    const game = data.game ? new Match() : null
    if (game) restore(game, data.game)
    const r: Room = {
      rules: defaultRules,
      round: game ? 1 : 0,
      remaining: 0,
      ...data,
      game,
      players: [null, null],
      clock: performance.now(),
      deadline: 0,
      chatAt: [0, 0],
    }
    if (data.deadline)
      r.remaining = Math.max(1, Math.min(data.remaining, data.deadline - Date.now()))
    // A shot and its revision are saved together before broadcasting. Replay
    // an interrupted shot from that snapshot without accepting a second input.
    if (game?.moving) {
      advance(r, 240 * 120)
      save(r)
    }
    rooms.set(r.id, r)
  }
  function closeRoom(r: Room) {
    remove.run(r.id)
    rooms.delete(r.id)
    for (const p of r.players)
      if (p) {
        p.emit('closed')
        p.disconnect()
      }
  }
  const io = new Server(http, {
    transports: ['websocket'],
    serveClient: false,
    maxHttpBufferSize: 4096,
    allowRequest: (req, done) => done(null, req.headers.origin === origin),
  })
  const tick = setInterval(() => {
    const now = performance.now()
    for (const r of rooms.values()) {
      if (r.deadline) expireTurn(r)
      if (!r.game?.moving) continue
      const steps = Math.min(240, Math.floor((now - r.clock) / (STEP * 1000)))
      r.clock += steps * STEP * 1000
      advance(r, steps)
      if (!r.game.moving) {
        save(r)
        announce(r)
      }
    }
  }, 1000 / 60)
  const cleanup = setInterval(() => {
    for (const room of rooms.values()) if (room.expires <= Date.now()) closeRoom(room)
  }, 60000)

  io.on('connection', (s) => {
    let room: Room | undefined,
      seat: Seat = 0
    let windowStart = Date.now(),
      requests = 0
    const limit = () => {
      if (Date.now() - windowStart >= 1000) {
        windowStart = Date.now()
        requests = 0
      }
      if (++requests > 24) {
        s.disconnect()
        return true
      }
      return false
    }
    s.on('enter', (entry: Entry, reply: (value: Ticket | string) => void) => {
      if (limit() || typeof reply !== 'function') return
      if (room || !entry || typeof entry !== 'object') return reply('无法进入该房间')
      let token = secret(),
        invite: string | undefined
      if (entry.type === 'create') {
        if (!validGuide(entry.guide)) return reply('请先选择辅助方式')
        const rules = readRules(entry.rules)
        if (!rules) return reply('请检查玩法、出杆时间、局数和计分设置')
        if (rooms.size >= 64) return reply('房间已满，请稍后重试')
        invite = secret()
        room = {
          rules,
          round: 0,
          remaining: 0,
          deadline: 0,
          chatAt: [0, 0],
          id: randomBytes(10).toString('hex'),
          guide: entry.guide,
          revision: 0,
          ready: [false, false],
          game: null,
          tokens: [digest(token)],
          invitation: digest(invite),
          expires: Date.now() + 600000,
          players: [null, null],
          stroke: null,
          clock: 0,
        }
        rooms.set(room.id, room)
      } else {
        const r = rooms.get(entry.id)
        if (!r || r.expires <= Date.now()) return reply('房间不存在或邀请已过期')
        if (entry.type === 'join') {
          if (
            r.tokens.length !== 1 ||
            !validToken(entry.invite) ||
            digest(entry.invite) !== r.invitation
          )
            return reply('邀请无效或座位已满')
          seat = 1
          r.tokens.push(digest(token))
          r.invitation = ''
          r.expires = Date.now() + ttl
          r.revision++
        } else if (entry.type === 'resume' && validToken(entry.token)) {
          const i = r.tokens.indexOf(digest(entry.token))
          if (i !== 0 && i !== 1) return reply('无法恢复该座位')
          seat = i
          token = entry.token
          r.players[i]?.disconnect()
        } else return reply('无法进入该房间')
        room = r
      }
      room.players[seat] = s
      if (room.players.every(Boolean) && room.remaining) room.deadline = Date.now() + room.remaining
      save(room)
      reply({ id: room.id, token, seat, invite })
      announce(room)
    })
    // Transient cues never advance the match revision or touch the database.
    let lastAim = -Infinity
    s.on('aim', (data: Aim) => {
      const r = room
      if (
        !r?.game ||
        r.players[seat] !== s ||
        !r.players[1 - seat] ||
        data?.revision !== r.revision ||
        performance.now() - lastAim < 30 ||
        expireTurn(r)
      )
        return
      lastAim = performance.now()
      const aim = preview(r.game, seat, data)
      if (aim) r.players[1 - seat]?.volatile.emit('aim', aim)
    })
    s.on('line', (id: number) => {
      if (limit()) return
      const r = room
      if (
        !r?.game ||
        r.players[seat] !== s ||
        !r.players[1 - seat] ||
        r.game.winner >= 0 ||
        !Number.isInteger(id) ||
        id < 0 ||
        id >= quickLines.length ||
        Date.now() - r.chatAt[seat] < 1500
      )
        return
      r.chatAt[seat] = Date.now()
      for (const player of r.players) player?.emit('line', { id, seat })
    })
    s.on(
      'action',
      (packet: { revision: number; action: Action }, reply: (reason: string) => void) => {
        if (limit() || typeof reply !== 'function') return
        const r = room
        if (!r || r.players[seat] !== s || !packet?.action) return reply('请重新进入房间')
        const a = packet.action
        if (!r.players.every(Boolean)) return reply('等待对方连接')
        if (expireTurn(r)) return reply('本杆已超时')
        if (packet.revision !== r.revision) {
          s.emit('state', state(r))
          return reply('局面已更新，请重新操作')
        }
        if (a.type === 'ready') {
          if (r.game && r.rules.rounds && r.round >= r.rules.rounds && r.game.winner >= 0)
            return reply('本场已结束')
          if (a.guide !== r.guide) return reply('双方辅助方式必须一致')
          if ((r.game && r.game.winner < 0) || r.ready[seat]) return reply('请核对当前对局')
          r.ready[seat] = true
          if (r.ready.every(Boolean)) {
            if (!r.game) {
              r.game = new Match()
              r.game.chase = { ...r.rules.chase }
            }
            r.game.reset(r.rules.mode, false, r.round > 0)
            r.round++
            startTurn(r)
            r.ready = [false, false]
            r.revision++
          }
        } else {
          if (!r.game || !play(r.game, seat, a)) return reply('当前不能执行该操作')
          if (a.type === 'strike') {
            r.remaining = r.deadline = 0
            r.clock = performance.now()
            r.stroke = { angle: a.angle, power: a.power }
          } else if (a.type === 'pass' || a.type === 'passBreak') startTurn(r)
          r.revision++
        }
        r.expires = Date.now() + ttl
        save(r)
        announce(r)
        reply('')
      },
    )
    s.on('leave', () => {
      if (room && room.players[seat] === s) closeRoom(room)
    })
    s.on('disconnect', () => {
      if (!room || room.players[seat] !== s) return
      if (rooms.has(room.id) && room.deadline) {
        expireTurn(room)
        room.remaining = Math.max(1, remaining(room))
        room.deadline = 0
        save(room)
      }
      room.players[seat] = null
      if (rooms.has(room.id)) announce(room)
    })
  })
  return {
    health: () => !!db.prepare('SELECT 1').get(),
    async close() {
      clearInterval(tick)
      clearInterval(cleanup)
      await io.close()
      db.close()
    },
  }
}
