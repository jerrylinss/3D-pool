import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { io } from 'socket.io-client'
import { createPool } from '../server/http.ts'
import { Match } from '../src/game.ts'
import { play, preview, readRules } from '../server/match.ts'
import { defaultRules, seriesOver } from '../shared/room.ts'
import { ball } from '../src/model.ts'
import { restore, snapshot } from '../shared/room.ts'

const shot = { type: 'strike', power: 3, angle: 0, lift: 0, spin: { x: 0, z: 0 } }
test('rules, timer fouls, nine ball push and preview validation', () => {
  assert.equal(readRules().seconds, 0)
  assert.equal(readRules().rounds, 0)
  for (const bad of [
    { seconds: -1 },
    { seconds: 601 },
    { rounds: 1.5 },
    { rounds: 100 },
    { mode: 5 },
    { mode: 'chase', chase: { count: 8 } },
  ]) {
    assert.equal(readRules({ ...defaultRules, ...bad }), null)
  }
  const m = new Match()
  const a = {
    revision: 1,
    angle: 1,
    spin: { x: 0, z: 0 },
    lift: 30,
    back: 0.2,
    locked: true,
    placement: null,
  }
  assert.deepEqual(preview(m, 0, a), a)
  assert.equal(preview(m, 1, a), null)
  assert.equal(preview(m, 0, { ...a, spin: { x: 1, z: 1 } }), null)
  assert.equal(preview(m, 0, { ...a, back: 10 }), null)
  m.timeout()
  assert.equal(m.hand, 'head')
  assert.equal(m.turn, 1)
  assert.deepEqual(m.score, [0, 0])
  m.reset(9, false)
  m.opening = false
  m.canPush = true
  assert.equal(play(m, 1, { type: 'togglePush' }), false)
  assert.equal(play(m, 0, { type: 'togglePush' }), true)
  assert.equal(snapshot(m).push, true)
  assert.equal(play(m, 0, shot), true)
  while (m.moving) m.advance(() => {})
  assert.equal(m.choice, 'push')
  assert.equal(play(m, 1, { type: 'pass' }), true)
  assert.equal(m.turn, 0)
  m.choice = 'illegal'
  assert.equal(play(m, 0, { type: 'accept' }), true)
  assert.equal(m.choice, '')
  for (let i = 0; i < 5; i++) m.timeout()
  assert.equal(m.winner, 1)
  assert.deepEqual(m.score, [0, 1])
  m.reset('chase', false)
  m.chase.foul = 2
  for (let i = 0; i < 5; i++) m.timeout()
  assert.equal(m.winner, 1)
  assert.deepEqual(m.score, [4, 8])
})

test(
  'timed chase, transient aim, preset messages, reconnect and final round',
  { timeout: 16000 },
  async () => {
    const origin = 'http://127.0.0.1:5188'
    const pool = createPool(':memory:', origin)
    pool.http.listen(0, '127.0.0.1')
    await once(pool.http, 'listening')
    const peers = []
    function client() {
      const c = io('http://127.0.0.1:' + pool.http.address().port, {
        transports: ['websocket'],
        extraHeaders: { Origin: origin },
        forceNew: true,
      })
      c.on('state', (s) => (c.state = s))
      peers.push(c)
      return c
    }
    const until = async (c, check) => {
      while (!c.state || !check(c.state)) await once(c, 'state')
    }
    const act = (c, action) =>
      c.timeout(2000).emitWithAck('action', { revision: c.state.revision, action })
    const ready = { type: 'ready', guide: 0 }
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    try {
      const h = client(),
        g = client()
      const ticket = await h.emitWithAck('enter', {
        type: 'create',
        guide: 0,
        rules: {
          mode: 'chase',
          seconds: 1,
          rounds: 1,
          chase: { ...defaultRules.chase, count: 5, foul: 2 },
        },
      })
      const t = await g.emitWithAck('enter', { type: 'join', id: ticket.id, invite: ticket.invite })
      await until(h, (s) => s.joined)
      await until(g, (s) => s.joined)
      assert.equal(await act(h, ready), '')
      assert.equal(await act(g, ready), '')
      await until(h, (s) => s.match)
      assert.equal(h.state.match.balls.length, 6)
      assert.equal(h.state.round, 1)
      const aim = {
        revision: h.state.revision,
        angle: 1,
        spin: { x: 0.25, z: 0.3 },
        lift: 8,
        back: 0.1,
        locked: true,
        placement: null,
      }
      const received = once(g, 'aim')
      h.emit('aim', aim)
      assert.deepEqual((await received)[0], aim)
      const lines = []
      h.on('line', (m) => lines.push(m))
      g.emit('line', 'not a preset')
      g.emit('line', 0)
      g.emit('line', 2)
      await wait(160)
      assert.deepEqual(lines, [{ id: 0, seat: 1 }])
      assert.equal(await act(h, { type: 'head' }), '')
      assert.ok(h.state.remaining < 950)
      g.disconnect()
      await until(h, (s) => !s.present[1])
      const left = h.state.remaining
      await wait(1100)
      assert.equal(h.state.match.turn, 0)
      const peer = client()
      await peer.emitWithAck('enter', { type: 'resume', id: t.id, token: t.token })
      await until(h, (s) => s.present[1])
      assert.ok(h.state.remaining <= left)
      await until(h, (s) => s.match.turn === 1)
      assert.deepEqual(h.state.match.score, [0, 2])
      assert.equal(h.state.match.hand, 'any')
      await until(h, (s) => s.match.winner >= 0)
      assert.equal(seriesOver(h.state), true)
      assert.deepEqual(h.state.match.score, [4, 8])
      assert.equal(h.state.remaining, 0)
      assert.match(await act(h, ready), /结束/)
    } finally {
      peers.forEach((p) => p.disconnect())
      await pool.close()
    }
  },
)
test('server validates turn, contact parameters, choice and legal placement', () => {
  const g = new Match()
  for (const bad of [
    { angle: NaN },
    { spin: { x: 2, z: 0 } },
    { lift: 90 },
    { lift: -1 },
    { power: 101 },
    { power: 0 },
    { spin: null },
  ]) {
    assert.equal(play(g, 0, { ...shot, ...bad }), false)
  }
  assert.equal(play(g, 1, shot), false)
  assert.equal(play(g, 0, { type: 'accept' }), false)
  assert.equal(play(g, 0, { type: 'head' }), true)
  assert.equal(play(g, 0, shot), false)
  assert.equal(play(g, 0, { type: 'place', point: { x: 0, z: 0 } }), false)
  assert.equal(play(g, 0, { type: 'place', point: { x: 0.2, z: 0.7 } }), true)
  assert.equal(play(g, 0, shot), true)
  assert.equal(play(g, 0, shot), false)
  while (g.moving) g.advance(() => {})
  assert.equal(g.choice, 'break')
  g.shot.pots.push(0)
  assert.equal(play(g, 1, { type: 'accept' }), false)
  assert.equal(play(g, 1, { type: 'free' }), true)
  assert.equal(g.hand, 'head')
})
test('restored in-flight shot uses the same collisions and win rules', () => {
  const a = new Match(),
    b = new Match()
  a.opening = false
  a.groups = [1, 2]
  a.balls = [ball(0, -0.38, 0), ball(8, 0.18, 0)]
  assert.equal(play(a, 0, { ...shot, angle: Math.PI / 2, power: 35 }), true)
  for (let i = 0; i < 60; i++) a.advance(() => {})
  restore(b, JSON.parse(JSON.stringify(snapshot(a))))
  for (const g of [a, b]) while (g.moving) g.advance(() => {})
  assert.equal(a.winner, 0)
  assert.deepEqual(b.score, [1, 0])
  // Compare the actual wire representation (JSON normalizes -0).
  assert.equal(JSON.stringify(snapshot(a)), JSON.stringify(snapshot(b)))
})
test(
  'two seats, consent, one-use invitation, reconnect, duplicate commands and SQLite restart',
  { timeout: 15000 },
  async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pool-'))
    const origin = 'http://127.0.0.1:5188'
    const clients = []
    async function open() {
      const pool = createPool(join(dir, 'test.sqlite'), origin)
      pool.http.listen(0, '127.0.0.1')
      await once(pool.http, 'listening')
      return pool
    }
    let pool = await open()
    const url = () => 'http://127.0.0.1:' + pool.http.address().port
    const client = (from = origin) => {
      const s = io(url(), {
        transports: ['websocket'],
        extraHeaders: { Origin: from },
        reconnection: false,
        forceNew: true,
      })
      clients.push(s)
      s.on('state', (state) => {
        s.latest = state
      })
      return s
    }
    const request = (s, event, payload) => s.timeout(2000).emitWithAck(event, payload)
    const enter = (s, payload) => request(s, 'enter', payload)
    const act = (s, action, revision = s.latest.revision) =>
      request(s, 'action', { revision, action })
    const until = async (s, fn) => {
      while (!s.latest || !fn(s.latest)) await once(s, 'state')
    }
    try {
      assert.equal((await fetch(url() + '/api/health')).status, 200)
      assert.equal((await fetch(url() + '/data/pool.sqlite')).status, 404)
      await once(client('https://other.invalid'), 'connect_error')
      const host = client(),
        guest = client(),
        third = client()
      assert.equal(typeof (await enter(host, { type: 'create' })), 'string')
      const h = await enter(host, { type: 'create', guide: 1 })
      const invite = { type: 'join', id: h.id, invite: h.invite }
      const g = await enter(guest, invite)
      await until(host, (s) => s.joined)
      assert.equal(typeof (await enter(third, invite)), 'string')
      assert.equal(
        typeof (await enter(third, { type: 'resume', id: h.id, token: g.token.slice(1) })),
        'string',
      )
      assert.ok(!JSON.stringify(guest.latest).includes(h.token))
      assert.ok(await act(guest, { type: 'ready', guide: 2 }))
      const ready = { type: 'ready', guide: 1 }
      assert.equal(await act(guest, ready), '')
      assert.ok(await act(guest, shot))
      assert.equal(guest.latest.match, null)
      assert.equal(await act(host, ready), '')
      await until(guest, (s) => s.match)
      assert.deepEqual(guest.latest.match, host.latest.match)
      assert.ok(await act(host, { type: 'guide', guide: 2 }))
      assert.ok(await act(guest, shot))
      const rev = host.latest.revision
      assert.equal(await act(host, shot, rev), '')
      assert.ok(await act(host, shot, rev))
      await until(guest, (s) => s.match.choice === 'break')
      assert.equal(guest.latest.match.turn, 1)
      host.disconnect()
      await until(guest, (s) => !s.present[0])
      assert.ok(await act(guest, { type: 'free' }))
      const resumed = client()
      const resume = (t) => ({ type: 'resume', id: t.id, token: t.token })
      await enter(resumed, resume(h))
      await until(guest, (s) => s.present[0])
      assert.equal(await act(guest, { type: 'free' }), '')
      assert.equal(await act(guest, { type: 'place', point: { x: 0, z: 0.72 } }), '')
      assert.equal(await act(guest, { ...shot, power: 32 }), '')
      await pool.close()
      pool = await open()
      const back = client(),
        peer = client()
      await enter(back, resume(h))
      await enter(peer, resume(g))
      await until(back, (s) => s.present.every(Boolean))
      await until(peer, (s) => s.match)
      assert.equal(back.latest.guide, 1)
      assert.equal(back.latest.match.moving, false)
      assert.deepEqual(back.latest, peer.latest)
      assert.ok(await act(back, shot, rev))
      await pool.close()

      // Load a last-ball fixture through the saved state, never through a client command.
      const db = new DatabaseSync(join(dir, 'test.sqlite'))
      const record = JSON.parse(db.prepare('SELECT data FROM rooms WHERE id=?').get(h.id).data)
      const last = new Match()
      last.opening = false
      last.groups = [1, 2]
      last.balls = [ball(0, -0.38, 0), ball(8, 0.18, 0)]
      record.game = snapshot(last)
      record.stroke = null
      db.prepare('UPDATE rooms SET data=? WHERE id=?').run(JSON.stringify(record), h.id)
      db.close()
      pool = await open()
      const left = client(),
        right = client()
      await enter(left, resume(h))
      await enter(right, resume(g))
      await until(left, (s) => s.present.every(Boolean))
      assert.equal(await act(left, { ...shot, angle: Math.PI / 2, power: 35 }), '')
      await until(right, (s) => s.match.winner === 0)
      await until(left, (s) => s.match.winner === 0)
      assert.deepEqual(left.latest.match.score, [1, 0])
      assert.deepEqual(left.latest, right.latest)
      assert.equal(await act(right, ready), '')
      assert.equal(right.latest.match.winner, 0)
      assert.ok(await act(left, { type: 'ready', guide: 0 }))
      assert.equal(await act(left, ready), '')
      await until(right, (s) => s.match.opening)
      assert.equal(right.latest.match.turn, 1)
      assert.equal(right.latest.guide, 1)
      assert.deepEqual(right.latest.match.score, [1, 0])
      const closed = once(right, 'closed')
      left.emit('leave')
      await closed
      assert.equal(typeof (await enter(client(), resume(h))), 'string')
    } finally {
      for (const s of clients) s.disconnect()
      await pool.close()
      unlinkSync(join(dir, 'test.sqlite'))
      rmdirSync(dir)
    }
  },
)
