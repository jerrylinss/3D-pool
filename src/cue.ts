import { geometry, spec, R, clamp, type Table, type Point, type Ball } from './model'
import { MAX_DRAW_LENGTH, REST_GAP } from './stroke'

// Rendering and the swept clearance envelope share the same dimensions.
export const cueSections = [
  [0, 0.005, 0.0054, 0.006],
  [0.005, 0.009, 0.006, 0.006],
  [0.009, 0.034, 0.006, 0.0062],
  [0.034, 0.72, 0.0062, 0.011],
  [0.72, 1.46, 0.011, 0.016],
] as const
export const cueBands = [0.722, 0.74, 0.89, 0.905, 1.38, 1.43]
export const bandRadius = (s: number) => 0.0115 + s * 0.0035
const maxReach = 1.46 + R + REST_GAP + MAX_DRAW_LENGTH
const tipRadius = 0.00645,
  taper = 0.012
const offset = R / 2
export const DEFAULT_LIFT = 0
export const MAX_MANUAL_LIFT = 18
const maxLift = 26
const rad = Math.PI / 180
const minReach = R * Math.cos((30 + maxLift) * rad)

// Close the rubber chains around the back of each pocket. This leaves the
// throat open but includes the leather and wooden frame behind it.
function boundaries(mode: Table) {
  const { rails, pockets } = geometry(mode)
  for (const p of pockets) {
    const angle = Math.atan2(Math.sign(p.z), Math.sign(p.x))
    const sweep = p.z === 0 ? Math.PI / 2 : mode !== 9 ? Math.PI / 2 : 1.82
    rails.push(
      Array.from({ length: 25 }, (_, i) => {
        const a = angle + sweep * (i / 12 - 1)
        return { x: p.x + p.r * Math.cos(a), z: p.z + p.r * Math.sin(a) }
      }),
    )
  }
  return rails.flatMap((chain) =>
    chain.slice(1).map((b, i) => {
      const a = chain[i],
        dx = b.x - a.x,
        dz = b.z - a.z
      const length = Math.hypot(dx, dz)
      return { a, b, ux: dx / length, uz: dz / length, length }
    }),
  )
}
const edges = { 8: boundaries(8), 9: boundaries(9), wide: boundaries('wide') }

// Sweep a widening disk along the shaft. Test the line faces and round
// end caps analytically, including glancing contact with a pocket jaw.
export function railDistance(mode: Table, origin: Point, back: Point) {
  let nearest = maxReach
  const cap = (x: number, z: number) => {
    const c = x * x + z * z - tipRadius * tipRadius
    if (c <= 0) {
      nearest = 0
      return
    }
    const dot = x * back.x + z * back.z + tipRadius * taper
    const det = dot * dot - (1 - taper * taper) * c
    if (dot > 0 && det >= 0) nearest = Math.min(nearest, c / (dot + Math.sqrt(det)))
  }
  for (const { a, b, ux, uz, length } of edges[mode]) {
    const x = a.x - origin.x,
      z = a.z - origin.z
    const normal = x * uz - z * ux
    const gap = Math.abs(normal) - tipRadius
    const rate = Math.sign(normal) * (back.x * uz - back.z * ux) + taper
    if (gap > 0 && (rate <= 0 || gap > rate * nearest)) continue
    const t = gap <= 0 ? 0 : gap / rate
    const u = (t * back.x - x) * ux + (t * back.z - z) * uz
    if (u >= 0 && u <= length) nearest = t
    else {
      cap(x, z)
      cap(b.x - origin.x, b.z - origin.z)
    }
  }
  return nearest
}

export function resolveCue(
  mode: Table,
  white: Point,
  angle: number,
  requested: Point,
  requestedLift: number,
  balls: readonly Ball[] = [],
) {
  const back = { x: -Math.sin(angle), z: Math.cos(angle) }
  const right = { x: back.z, z: -back.x }
  // Project each live ball into the longitudinal and lateral axes of the cue.
  // Exclude the line of play in FRONT of the white, including the intended target.
  const obstacles = balls.flatMap((b) => {
    if (!b.id || b.down) return []
    const x = b.x - white.x,
      z = b.z - white.z
    const along = x * back.x + z * back.z
    const across = x * right.x + z * right.z
    if (along <= 0 || along > maxReach + R || Math.abs(across) > R + 0.018 + offset) return []
    // A section touching this ball can be at most one combined radius
    // behind its projection. Bound the shaft thickness over the whole stroke.
    const radius = R + Math.min(0.017, tipRadius + taper * (along + R + 0.017)) + 0.0005
    return [{ id: b.id, along, across, radius }]
  })
  const height = spec[mode].height + (mode !== 9 ? 0.0015 : 0.003)
  const distanceFor = (side: number) =>
    Math.max(
      minReach,
      railDistance(
        mode,
        {
          x: white.x + right.x * side * offset,
          z: white.z + right.z * side * offset,
        },
        back,
      ),
    )
  // At horizontal distance d, the centreline is R + top/cos(a) + d*tan(a).
  // Its rise exceeds the shaft taper, so the first crossing is limiting,
  // even when the stick slides back and forth along this axis.
  function requiredTop(side: number, d: number, lift: number) {
    const a = lift * rad
    // When the entire cue stays on the bed, a level stroke needs no rail clearance.
    let top =
      d >= maxReach
        ? -Infinity
        : ((height + tipRadius + taper * d - R) * Math.cos(a) - d * Math.sin(a)) / offset
    let blocker = 0
    // In the plane normal to the shaft, a sphere excludes a disk.
    // Its centre is below the shaft by along*sin(a) plus the chosen offset.
    for (const b of obstacles) {
      const clearance = b.radius ** 2 - (b.across - side * offset) ** 2
      if (clearance <= 0) continue
      const min = (Math.sqrt(clearance) - b.along * Math.sin(a)) / offset
      if (min > top) {
        top = min
        blocker = b.id
      }
    }
    return { top, blocker }
  }
  let side = requested.x
  let distance = distanceFor(side)
  let lift = requestedLift
  const limit = (x: number) => Math.sqrt(Math.max(0, 1 - x * x))
  const initial = requiredTop(side, distance, lift)
  if (initial.top > requested.z) {
    // If the desired side spin cannot clear the obstruction even at maximum
    // elevation, keep the closest feasible offset towards the centre.
    if (requiredTop(side, distance, maxLift).top > limit(side)) {
      let ok = 0,
        blocked = side
      for (let i = 0; i < 16; i++) {
        const mid = (ok + blocked) / 2
        if (requiredTop(mid, distanceFor(mid), maxLift).top <= limit(mid)) ok = mid
        else blocked = mid
      }
      side = ok
      distance = distanceFor(side)
    }
    const target = clamp(
      requested.z,
      Math.min(requiredTop(side, distance, 14).top, limit(side)),
      limit(side),
    )
    let low = lift,
      high = maxLift
    for (let i = 0; i < 16; i++) {
      const mid = (low + high) / 2
      if (requiredTop(side, distance, mid).top > target) low = mid
      else high = mid
    }
    lift = high
  }
  const final = requiredTop(side, distance, lift)
  const top = clamp(Math.max(requested.z, final.top), -limit(side), limit(side))
  const spin = { x: side, z: top }
  const lateral = side * offset,
    vertical = top * offset
  const depth = Math.sqrt(R * R - lateral * lateral - vertical * vertical)
  const cos = Math.cos(lift * rad),
    sin = Math.sin(lift * rad)
  const gap = depth * cos - vertical * sin
  const contact = {
    x: white.x + right.x * lateral + back.x * gap,
    y: R + depth * sin + vertical * cos,
    z: white.z + right.z * lateral + back.z * gap,
  }
  return {
    spin,
    lift,
    contact,
    back,
    cos,
    sin,
    blocker: initial.top > requested.z ? final.blocker || initial.blocker : 0,
    adjusted: lift > requestedLift + 0.001 || top > requested.z + 0.0001 || side !== requested.x,
  }
}
export type CuePose = ReturnType<typeof resolveCue>

export function cuePosition(pose: CuePose, draw: number) {
  const { contact, cos, sin, back } = pose
  const travel = REST_GAP + draw
  return {
    x: contact.x + back.x * cos * travel,
    y: contact.y + sin * travel,
    z: contact.z + back.z * cos * travel,
  }
}
