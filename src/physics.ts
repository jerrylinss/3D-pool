import { type Ball, type Point, type Table, X, Z, D, R, clamp, geometry } from './model'

export const STEP = 1 / 240
const restitution = 0.96
export const events = () => ({
  first: 0,
  rails: new Set<number>(),
  cross: new Set<number>(),
  pots: [] as number[],
  hitRail: false,
})
export type Events = ReturnType<typeof events>
const tables = { 8: geometry(8), 9: geometry(9) }
const dot = (x: number, z: number, p: Point) => x * p.x + z * p.z
export function strike(
  b: Ball,
  angle: number,
  power: number,
  side: number,
  top: number,
  lift: number,
) {
  const speed = (0.18 + power * 9.1) * Math.sqrt(1 - 0.22 * (side * side + top * top))
  const v = speed * Math.cos(lift)
  const yaw = angle - 0.018 * side
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw)
  b.vx = v * sin
  b.vz = -v * cos
  // Only translation loses the vertical impulse to the bed. Resolve
  // contact torque in the inclined cue frame before cloth friction:
  // as the butt rises, side spin becomes horizontal roll (massé).
  const t = clamp(((lift * 180) / Math.PI - 5) / 13, 0, 1)
  const follow = (top * (1 + 0.25 * t * t * (3 - 2 * t)) * speed) / R
  const curve = (1.25 * side * speed * Math.sin(lift)) / R
  b.wx = -follow * cos + curve * sin
  b.wz = -follow * sin - curve * cos
  b.wy = (1.25 * side * v) / R
}
function friction(b: Ball, dt: number) {
  // Contact velocity v + omega cross (0,-R,0); I = 2 m R² / 5.
  const sx = b.vx + R * b.wz,
    sz = b.vz - R * b.wx
  const slip = Math.hypot(sx, sz)
  if (slip > 1e-6) {
    const k = Math.min(2 / 7, (2.08 * dt) / slip)
    b.vx -= sx * k
    b.vz -= sz * k
    b.wx += (2.5 * sz * k) / R
    b.wz -= (2.5 * sx * k) / R
  } else {
    const v = Math.hypot(b.vx, b.vz)
    const k = v ? Math.max(0, 1 - (0.196 * dt) / v) : 0
    b.vx *= k
    b.vz *= k
    b.wx = b.vz / R
    b.wz = -b.vx / R
  }
  b.wy = Math.sign(b.wy) * Math.max(0, Math.abs(b.wy) - (15 + 0.74 * Math.abs(b.wy)) * dt)
}
// A moving object ball can strike two resting neighbours at once in a tight
// rack. Solve both normal impulses together so the first array entry doesn't
// take nearly all the energy. Leave individual and moving contacts to collide.
function splitImpact(balls: Ball[], a: Ball, hit: Sound) {
  if (!a.id || a.vx * a.vx + a.vz * a.vz < 0.01) return
  let b: Ball | undefined, c: Ball | undefined
  for (const other of balls) {
    if (other.down || !other.id || other.vx || other.vz) continue
    const dx = other.x - a.x,
      dz = other.z - a.z
    if (Math.abs(dx * dx + dz * dz - D * D) > 1e-9 || a.vx * dx + a.vz * dz <= 0) continue
    if (!b) b = other
    else if (!c) c = other
    else return
  }
  if (!b || !c) return
  const db = Math.hypot(b.x - a.x, b.z - a.z),
    dc = Math.hypot(c.x - a.x, c.z - a.z)
  const bx = (b.x - a.x) / db,
    bz = (b.z - a.z) / db
  const cx = (c.x - a.x) / dc,
    cz = (c.z - a.z) / dc
  const u = a.vx * bx + a.vz * bz,
    v = a.vx * cx + a.vz * cz
  const cosine = bx * cx + bz * cz
  // Equal masses: 2j + cosine*k = (1+e)u, cosine*j + 2k = (1+e)v.
  const scale = (1 + restitution) / (4 - cosine * cosine)
  const j = scale * (2 * u - cosine * v),
    k = scale * (2 * v - cosine * u)
  if (j <= 0 || k <= 0) return
  b.vx = j * bx
  b.vz = j * bz
  c.vx = k * cx
  c.vz = k * cz
  a.vx -= b.vx + c.vx
  a.vz -= b.vz + c.vz
  hit('ball', Math.max(u, v), a.x, a.z)
}
export function contactImpulse(normalSpeed: number, tangentSpeed: number) {
  const impulse = (normalSpeed * (1 + restitution)) / 2
  const tangent = clamp(tangentSpeed / 7, -0.045 * impulse, 0.045 * impulse)
  return { impulse, tangent }
}
function collide(a: Ball, b: Ball, e: Events, hit: Sound) {
  const dx = b.x - a.x,
    dz = b.z - a.z
  if (dx * dx + dz * dz > D * D + 1e-12) return
  const d = Math.hypot(dx, dz) || 1e-9,
    nx = dx / d,
    nz = dz / d
  const shift = (D - d) * 0.5
  a.x -= shift * nx
  a.z -= shift * nz
  b.x += shift * nx
  b.z += shift * nz
  const vx = a.vx - b.vx,
    vz = a.vz - b.vz,
    v = vx * nx + vz * nz
  if (v <= 0) return
  if (!e.first && (a.id === 0 || b.id === 0)) e.first = a.id || b.id
  const { impulse, tangent } = contactImpulse(v, vz * nx - vx * nz - R * (a.wy + b.wy))
  const ix = nx * impulse - nz * tangent,
    iz = nz * impulse + nx * tangent
  a.vx -= ix
  a.vz -= iz
  b.vx += ix
  b.vz += iz
  a.wy += (2.5 * tangent) / R
  b.wy += (2.5 * tangent) / R
  if (v > 0.1) hit('ball', v, a.x, a.z)
}
export type Sound = (
  kind: 'ball' | 'rail' | 'pot' | 'cue' | 'roll',
  speed: number,
  x: number,
  z: number,
  pottedId?: number,
) => void
function sink(b: Ball, e: Events, hit: Sound, pocket: Point) {
  b.down = 0.001
  e.pots.push(b.id)
  hit('pot', Math.hypot(b.vx, b.vz), pocket.x, pocket.z, b.id)
}
// Inward cushion normal. The planner uses the same loss of normal and
// tangential speed for one-cushion escapes as the collision solver.
export function railRebound(vx: number, vz: number, wy: number, nx: number, nz: number) {
  const v = -nx * vx - nz * vz
  const side = clamp((nz * vx - nx * vz - wy * R) * 0.24, -0.2 * v, 0.2 * v)
  return {
    x: vx + (1.81 * v * nx - side * nz),
    z: vz + (1.81 * v * nz + side * nx),
    side,
  }
}
function edges(b: Ball, mode: Table, e: Events, hit: Sound, dt: number) {
  if (Math.abs(b.x) < X - R && Math.abs(b.z) < Z - R) return
  const { pockets, rails } = tables[mode]
  // A single substep can cross both the capture circle and a rounded jaw.
  // Use the guide's swept first contact to order these near-simultaneous hits.
  for (const p of pockets) {
    if ((b.x - p.x) ** 2 + (b.z - p.z) ** 2 > p.capture ** 2) continue
    const speed = Math.hypot(b.vx, b.vz)
    const prev = { x: b.x - b.vx * dt, z: b.z - b.vz * dt }
    if (
      speed &&
      (prev.x - p.x) ** 2 + (prev.z - p.z) ** 2 > p.capture ** 2 &&
      trace(prev, { x: b.vx / speed, z: b.vz / speed }, [], mode).id === -2
    )
      return sink(b, e, hit, p)
  }
  // A curved lip is one continuous cushion. Resolve only its closest
  // point so neighbouring samples cannot apply multiple impulses.
  for (const chain of rails) {
    let best = R * R,
      nx = 0,
      nz = 0
    for (let i = 1; i < chain.length; i++) {
      const a = chain[i - 1],
        c = chain[i],
        dx = c.x - a.x,
        dz = c.z - a.z
      const t = clamp(((b.x - a.x) * dx + (b.z - a.z) * dz) / (dx * dx + dz * dz), 0, 1)
      const x = b.x - a.x - dx * t,
        z = b.z - a.z - dz * t
      const d2 = x * x + z * z
      if (d2 < best) {
        best = d2
        nx = x
        nz = z
      }
    }
    if (best >= R * R) continue
    const d = Math.sqrt(best) || 1e-9
    nx /= d
    nz /= d
    b.x += nx * (R - d)
    b.z += nz * (R - d)
    const v = -nx * b.vx - nz * b.vz
    if (v <= 0) continue
    const rebound = railRebound(b.vx, b.vz, b.wy, nx, nz)
    b.vx = rebound.x
    b.vz = rebound.z
    b.wy += (rebound.side * 2.5) / R
    if (e.first) {
      e.hitRail = true
      if (b.id) e.rails.add(b.id)
    }
    if (v > 0.12) hit('rail', v, b.x, b.z)
  }
  // Test the slate cut only after contact with the jaws. Reaching the
  // visible mouth alone does not count as falling in.
  for (const p of pockets) {
    if ((b.x - p.x) ** 2 + (b.z - p.z) ** 2 < p.capture ** 2) {
      return sink(b, e, hit, p)
    }
  }
}
// Solve |relativePosition + relativeVelocity * t|² = D² before advancing.
// This also catches grazing hits whose endpoints both lie outside the ball.
function firstImpact(balls: Ball[], limit: number) {
  let time = limit
  for (let i = 0; i < balls.length; i++) {
    const a = balls[i]
    if (a.down) continue
    for (let j = i + 1; j < balls.length; j++) {
      const b = balls[j]
      if (b.down) continue
      const x = a.x - b.x,
        z = a.z - b.z,
        vx = a.vx - b.vx,
        vz = a.vz - b.vz
      const approach = x * vx + z * vz
      if (approach >= 0) continue
      const gap = x * x + z * z - D * D
      if (gap < 1e-12 || gap > -2 * approach * time) continue
      const speed2 = vx * vx + vz * vz
      const disc = approach * approach - speed2 * gap
      if (disc > 0) time = Math.min(time, gap / (Math.sqrt(disc) - approach) + 1e-9)
    }
  }
  return time
}
export function step(balls: Ball[], mode: Table, e: Events, hit: Sound = () => {}) {
  let max = 0
  for (const b of balls) {
    if (b.down) {
      if (b.down < 0.65) {
        const pocket = tables[mode].pockets.find(
          (p) => (p.x - b.x) ** 2 + (p.z - b.z) ** 2 <= p.r * p.r,
        )
        if (pocket) {
          const roll = 1 - Math.exp(-22 * STEP)
          b.x += (pocket.x - b.x) * roll
          b.z += (pocket.z - b.z) * roll
        }
      }
      b.down = Math.min(1, b.down + STEP * 4)
      continue
    }
    // Resolve contacts that already touch before firstImpact advances time.
    splitImpact(balls, b, hit)
    max = Math.max(max, Math.hypot(b.vx, b.vz))
  }
  // Bound travel between contact solves to one fifth of a radius.
  const limit = STEP / Math.max(1, Math.ceil((max * STEP) / (R * 0.2)))
  let left = STEP
  for (let k = 0; left > 1e-10; k++) {
    const dt = k < 32 ? firstImpact(balls, Math.min(left, limit)) : Math.min(left, limit)
    left -= dt
    for (const b of balls)
      if (!b.down) {
        b.x += b.vx * dt
        b.z += b.vz * dt
        if (b.id && b.z >= X - R) e.cross.add(b.id)
        edges(b, mode, e, hit, dt)
      }
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < balls.length; i++)
        if (!balls[i].down) {
          if (pass === 0) splitImpact(balls, balls[i], hit)
          for (let j = i + 1; j < balls.length; j++)
            if (!balls[j].down) collide(balls[i], balls[j], e, hit)
        }
    }
  }
  for (const b of balls) if (!b.down) friction(b, STEP)
  return balls.some((b) =>
    b.down ? b.down < 1 : Math.hypot(b.vx, b.vz, b.wy * R, b.wx * R, b.wz * R) > 0.0001,
  )
}

// Ray cast against expanded ball surfaces and rail faces for the aiming guide.
export function trace(start: Point, dir: Point, balls: Ball[], mode: Table, skip = 0) {
  let distance = 5,
    id = -1,
    normal = { x: 0, z: 0 }
  function circle(p: Point, r: number, n: number) {
    const x = p.x - start.x,
      z = p.z - start.z,
      t = dot(x, z, dir),
      delta = r * r - x * x - z * z + t * t
    if (delta <= 0 || t <= 0) return
    const d = Math.max(0, t - Math.sqrt(delta))
    if (d < distance) {
      distance = d
      id = n
      normal = { x: (x - dir.x * d) / r, z: (z - dir.z * d) / r }
    }
  }
  for (const b of balls) if (!b.down && b.id && b.id !== skip) circle(b, D, b.id)
  for (const p of tables[mode].pockets) circle(p, p.capture, -2)
  for (const rail of tables[mode].rails)
    for (let i = 1; i < rail.length; i++) {
      const a = rail[i - 1],
        b = rail[i],
        x = b.x - a.x,
        z = b.z - a.z,
        l = Math.hypot(x, z)
      const sign = Math.sign(dot(-z, x, dir)),
        nx = (-sign * z) / l,
        nz = (sign * x) / l
      const d = ((a.x - start.x) * nx + (a.z - start.z) * nz - R) / dot(nx, nz, dir)
      const t = (start.x + dir.x * d - a.x) * x + (start.z + dir.z * d - a.z) * z
      if (d >= 0 && d < distance && t >= 0 && t <= l * l) {
        distance = d
        id = -1
        normal = { x: nx, z: nz }
      }
      circle(a, R, -1)
      if (i === rail.length - 1) circle(b, R, -1)
      circle(b, R, -1)
    }
  return { x: start.x + dir.x * distance, z: start.z + dir.z * distance, distance, id, normal }
}
