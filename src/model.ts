export type Mode = 8 | 9
export type Point = { x: number; z: number }
export const X = 0.635,
  Z = 1.27,
  R = 0.028575,
  D = 2 * R
export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
export const spec = {
  8: { corner: 0.084, side: 0.087, height: 0.042, rail: 0.145, end: 0.145 },
  9: { corner: 0.115, side: 0.127, height: 0.0375, rail: 0.195, end: 0.17 },
}
export function geometry(mode: Mode) {
  const t = spec[mode],
    c = t.corner / Math.SQRT2 + (mode === 8 ? 0.019 : 0.011),
    s = t.side / 2
  const pockets: { x: number; z: number; r: number }[] = []
  const rails: Point[][] = []
  // Each chain follows the rubber nose, including the jaws, from one pocket to the next.
  for (const a of [-1, 1]) {
    pockets.push({ x: a * (X + 0.026), z: 0, r: s + 0.006 })
    for (const b of [-1, 1]) {
      pockets.push({ x: a * (X + 0.011), z: b * (Z + 0.011), r: t.corner / 2 + 0.009 })
      const jaw =
        mode === 8
          ? [
              [0.048, -0.023],
              [0.017, -0.011],
              [0.005, -0.005],
              [0, 0],
              [0, 0.013],
              [0.005, 0.024],
              [0.016, 0.032],
              [0.042, 0.037],
            ]
          : [
              [0.05, -0.009],
              [0, 0],
              [0, 0.011],
              [0.042, 0.042],
            ]
      const points = jaw.map(([dx, dz], i) => ({
        x: a * (X + dx),
        z: b * (i < jaw.length / 2 ? s + dz : Z - c + dz),
      }))
      rails.push(points)
    }
    const end =
      mode === 8
        ? [
            [0.037, 0.042],
            [0.032, 0.016],
            [0.024, 0.005],
            [0.013, 0],
          ]
        : [
            [0.042, 0.042],
            [0.011, 0],
          ]
    const left = end.map(([dx, dz]) => ({ x: -X + c - dx, z: a * (Z + dz) }))
    rails.push([
      ...left,
      ...left
        .slice()
        .reverse()
        .map((p) => ({ x: -p.x, z: p.z })),
    ])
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
export function rack(mode: Mode) {
  const balls = [ball(0, 0, X + 0.002)]
  const rows =
    mode === 8
      ? [[1], [10, 3], [6, 8, 13], [11, 5, 14, 2], [7, 12, 4, 15, 9]]
      : [[1], [2, 7], [6, 9, 3], [5, 4], [8]]
  rows.forEach((row, i) =>
    row.forEach((id, k) =>
      balls.push(
        ball(
          id,
          (k - (row.length - 1) / 2) * D,
          -X - (i - (mode === 9 ? 2 : 0)) * D * Math.sqrt(0.75),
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
