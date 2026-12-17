export type Mode = 8 | 9
export type GameMode = Mode | 'chase'
export type Table = Mode | 'wide'
export type Point = { x: number; z: number }
export const X = 0.635,
  Z = 1.27,
  R = 0.028575,
  D = 2 * R
export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
export const spec = {
  8: { corner: 0.085, side: 0.085, height: 0.042, rail: 0.145, end: 0.145 },
  wide: { corner: 0.09, side: 0.09, height: 0.042, rail: 0.145, end: 0.145 },
  9: { corner: 0.115, side: 0.127, height: 0.0375, rail: 0.195, end: 0.17 },
}
export type Pocket = Point & { r: number; capture: number }
export const backing = 0.048
// Q8 Pro specifies the opening, but not the templates for the two jaw radii.
// Construct tangent arcs and straight throats in the local rail frame (metres).
function roundedJaws(t: (typeof spec)[8]) {
  const r = t.corner / 2,
    s = t.side / 2
  const sideRadius = 0.025,
    cornerRadius = 0.035
  const side: Point[] = [{ x: backing, z: s }]
  const corner: Point[] = []
  // The distance between the two diagonal tangents is exactly 2r.
  const setback = Math.SQRT2 * r + (Math.SQRT2 - 1) * cornerRadius
  for (let i = 0; i <= 16; i++) {
    const a = ((i / 16) * Math.PI) / 2
    side.push({ x: sideRadius * (1 - Math.sin(a)), z: s + sideRadius * (1 - Math.cos(a)) })
    corner.push({
      x: cornerRadius * (1 - Math.cos(a / 2)),
      z: -setback + cornerRadius * Math.sin(a / 2),
    })
  }
  corner.push({ x: backing, z: backing - Math.SQRT2 * r })
  return { side, corner }
}
function straightJaws() {
  const s = spec[9].side / 2,
    c = spec[9].corner / Math.SQRT2
  return {
    side: [
      { x: 0.05, z: s - 0.009 },
      { x: 0, z: s },
    ],
    corner: [
      { x: 0, z: -c },
      { x: 0.042, z: -c + 0.031 },
    ],
  }
}
export function geometry(mode: Table) {
  const rounded = mode !== 9,
    t = spec[mode]
  const { side, corner } = rounded ? roundedJaws(t) : straightJaws()
  const pockets: Pocket[] = []
  const rails: Point[][] = []
  const cornerR = t.corner / 2 + (rounded ? 0 : 0.009),
    sideR = t.side / 2 + (rounded ? 0 : 0.006)
  const center = rounded ? backing - cornerR / Math.SQRT2 : 0.011
  const lip = rounded ? 0.0035 : 0.008
  for (const a of [-1, 1]) {
    pockets.push({ x: a * (X + (rounded ? backing : 0.026)), z: 0, r: sideR, capture: sideR - lip })
    for (const b of [-1, 1]) {
      pockets.push({ x: a * (X + center), z: b * (Z + center), r: cornerR, capture: cornerR - lip })
      rails.push([
        ...side.map((p) => ({ x: a * (X + p.x), z: b * p.z })),
        ...corner.map((p) => ({ x: a * (X + p.x), z: b * (Z + p.z) })),
      ])
    }
    // Mirror the same jaw across the pocket bisector for the short rail.
    const right = corner.map((p) => ({ x: X + p.z, z: a * (Z + p.x) }))
    rails.push([...right.map((p) => ({ x: -p.x, z: p.z })).reverse(), ...right])
  }
  return { pockets, rails }
}
export const ball = (id: number, x: number, z: number) => ({
  id,
  x,
  z,
  vx: 0,
  vz: 0,
  wx: 0,
  wy: 0,
  wz: 0,
  down: 0,
})
export type Ball = ReturnType<typeof ball>
// Half-ball offsets keep the abbreviated racks in contact, including the
// asymmetric last row of the five- and seven-ball layouts.
const chaseRows: Record<number, number[][]> = {
  4: [[1], [3, 9], [2]],
  5: [[1], [3, 4], [2, 9]],
  6: [[1], [3, 4], [5, 9, 2]],
  7: [[1], [3, 4], [5, 9, 6], [2]],
  8: [[1], [3, 4], [5, 9, 6], [7, 2]],
  9: [[1], [3, 4], [5, 9, 6], [7, 8], [2]],
}
export function rack(mode: GameMode, count = 9) {
  const balls = [ball(0, 0, X + 0.002)]
  const rows =
    mode === 'chase'
      ? chaseRows[count]
      : mode === 8
        ? [[1], [10, 3], [6, 8, 13], [11, 5, 14, 2], [7, 12, 4, 15, 9]]
        : [[1], [2, 7], [6, 9, 3], [5, 4], [8]]
  rows.forEach((row, i) =>
    row.forEach((id, k) =>
      balls.push(
        ball(
          id,
          (k - (row.length - 1) / 2 + (mode === 'chase' && (row.length + i) % 2 === 0 ? -0.5 : 0)) *
            D,
          -X - (i - (mode === 9 || (mode === 'chase' && count >= 5) ? 2 : 0)) * D * Math.sqrt(0.75),
        ),
      ),
    ),
  )
  return balls
}
export const colors = [
  '#fff9e9',
  '#ffba09',
  '#0751b9',
  '#de2522',
  '#7629a6',
  '#ff6409',
  '#007851',
  '#8f162d',
  '#0a0c12',
]
export const color = (id: number) => colors[id > 8 ? id - 8 : id]
