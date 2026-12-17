import * as T from 'three'
import { cueSections, cueBands, bandRadius } from '../cue'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { X, Z, geometry, spec, backing, type Pocket, type Table } from '../model'
import { canvas, cloth, timber } from './materials'

export const mat = (color: string | number, roughness = 0.6, metalness = 0) =>
  new T.MeshStandardMaterial({ color, roughness, metalness })
export function mesh(g: T.Object3D, geo: T.BufferGeometry, m: T.Material, x = 0, y = 0, z = 0) {
  const o = new T.Mesh(geo, m)
  o.position.set(x, y, z)
  g.add(o)
  return o
}
export function box(
  g: T.Object3D,
  m: T.Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  r = 0,
) {
  return mesh(g, r ? new RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(w, h, d), m, x, y, z)
}
const sideJoin = 0.077,
  cornerJoin = 0.067

// Local +X points out of the table, along the bisector of the mouth.
// The leather and its copper support meet the cloth exactly at the throat.
function roundedPocket(
  group: T.Group,
  p: Pocket,
  H: number,
  brass: T.Material,
  leather: T.Material,
  inner: T.Material,
) {
  const frame = new T.Group()
  frame.position.set(p.x, 0, p.z)
  frame.rotation.y = -Math.atan2(Math.sign(p.z), Math.sign(p.x))
  group.add(frame)
  const shape = new T.Shape()
  shape.moveTo(0, p.r)
  if (p.z === 0) {
    const w = spec[8].rail - backing
    shape.lineTo(0, sideJoin)
    shape.lineTo(w - 0.018, sideJoin)
    shape.quadraticCurveTo(w, sideJoin, w, sideJoin - 0.018)
    shape.lineTo(w, -sideJoin + 0.018)
    shape.quadraticCurveTo(w, -sideJoin, w - 0.018, -sideJoin)
    shape.lineTo(0, -sideJoin)
  } else {
    const outer = spec[8].rail,
      inset = backing - p.r / Math.SQRT2
    const local = (x: number, z: number): [number, number] => [
      (x + z - 2 * inset) / Math.SQRT2,
      (x - z) / Math.SQRT2,
    ]
    shape.lineTo(...local(backing, -cornerJoin))
    shape.lineTo(...local(outer, -cornerJoin))
    shape.lineTo(...local(outer, 0.022))
    const control = 0.022 + (outer - 0.022) * 0.552285
    shape.bezierCurveTo(...local(outer, control), ...local(control, outer), ...local(0.022, outer))
    shape.lineTo(...local(-cornerJoin, outer))
    shape.lineTo(...local(-cornerJoin, backing))
  }
  shape.lineTo(0, -p.r)
  shape.absarc(0, 0, p.r, -Math.PI / 2, Math.PI / 2, false)
  shape.closePath()
  function layer(y: number, top: number, bevel: number, material: T.Material) {
    const g = new T.ExtrudeGeometry(shape, {
      depth: top - y - 2 * bevel,
      bevelOffset: -bevel,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 4,
      curveSegments: 24,
    })
    g.rotateX(-Math.PI / 2)
    mesh(frame, g, material, 0, y + bevel, 0)
  }
  layer(-0.061, H - 0.019, 0.002, leather)
  layer(H - 0.019, H - 0.013, 0.001, brass)
  layer(H - 0.013, H + 0.001, 0.005, leather)
  // Keep the lining just inside the leather to avoid coincident faces.
  mesh(
    frame,
    new T.CylinderGeometry(p.r - 0.0006, p.r - 0.0006, H - 0.007, 48, 1, true, 0, Math.PI),
    inner,
    0,
    (H - 0.007) / 2,
    0,
  )
  // Recessed seam and a line of short leather stitches, all in one draw call.
  const seam = mesh(
    frame,
    new T.TorusGeometry(p.r + 0.007, 0.0008, 6, 64, Math.PI),
    brass,
    0,
    H + 0.001,
    0,
  )
  seam.rotation.x = -Math.PI / 2
  seam.rotateZ(-Math.PI / 2)
  const stitch = new T.InstancedMesh(new T.CapsuleGeometry(0.00048, 0.0027, 2, 4), brass, 30)
  const pose = new T.Object3D()
  for (let i = 0; i < stitch.count; i++) {
    const a = Math.PI * ((i + 0.5) / stitch.count - 0.5),
      radius = p.r + 0.013
    pose.rotation.set(0, -a, 0, 'YXZ')
    pose.rotateX(Math.PI / 2)
    pose.position.set(Math.cos(a) * radius, H + 0.001, Math.sin(a) * radius)
    pose.updateMatrix()
    stitch.setMatrixAt(i, pose.matrix)
  }
  frame.add(stitch)
}
export function table(size: Table) {
  const mode = size === 'wide' ? 8 : size
  const group = new T.Group()
  const { pockets, rails } = geometry(size),
    t = spec[size],
    W = X + t.rail,
    L = Z + t.end,
    H = t.height
  const brass = mat(0xd6a75d, 0.26, 0.63),
    dark = mat(0x191619, 0.41),
    leather = mat(mode === 8 ? 0x5b3821 : 0x27201b, 0.52)
  const wood = new T.MeshStandardMaterial({ map: timber(), roughness: 0.31 })
  const pearl = mat(0xffedbe, 0.32, 0.2)
  box(group, dark, W * 2, 0.18, L * 2, 0, -0.152, 0, 0.065)
  box(group, brass, W * 2 - 0.02, 0.008, L * 2 - 0.02, 0, -0.215, 0, 0.004)
  box(group, wood, W * 2 - 0.08, 0.13, L * 2 - 0.08, 0, -0.266, 0, 0.034)
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      const x = a * (X - 0.08),
        z = b * (Z - 0.13)
      box(group, wood, 0.19, 0.56, 0.19, x, -0.515, z, 0.022)
      for (const y of [-0.34, -0.715]) box(group, brass, 0.2, 0.025, 0.2, x, y, z, 0.009)
      box(group, dark, 0.22, 0.065, 0.22, x, -0.768, z, 0.014)
    }
  const bed = new T.Shape()
  const u = X + 0.046,
    v = Z + 0.046
  const edgeX = X + 0.105,
    edgeZ = Z + 0.093
  bed.moveTo(-edgeX, -edgeZ)
  bed.lineTo(edgeX, -edgeZ)
  bed.lineTo(edgeX, edgeZ)
  bed.lineTo(-edgeX, edgeZ)
  bed.closePath()
  for (const p of pockets) {
    const path = new T.Path()
    path.absarc(p.x, -p.z, p.r, 0, Math.PI * 2, true)
    bed.holes.push(path)
    const inner = new T.MeshBasicMaterial({ color: 0x0b0807, side: T.DoubleSide })
    mesh(group, new T.CylinderGeometry(p.r, p.r * 0.88, 0.12, 48, 1, true), inner, p.x, -0.06, p.z)
    if (mode === 8) {
      roundedPocket(group, p, H, brass, leather, inner)
    } else {
      const lining = mesh(
        group,
        new T.CylinderGeometry(p.r, p.r, H, 56, 1, true, Math.PI * 0.47, Math.PI * 1.06),
        inner,
        p.x,
        H / 2,
        p.z,
      )
      lining.rotation.y = -Math.atan2(p.z === 0 ? 0 : Math.sign(p.z), Math.sign(p.x)) - Math.PI / 2
    }
    mesh(
      group,
      new T.CylinderGeometry(p.r * 0.92, p.r, 0.007, 48),
      new T.MeshBasicMaterial({ color: 0x030202 }),
      p.x,
      -0.052,
      p.z,
    )
    const rim = new T.TorusGeometry(p.r + 0.001, mode === 8 ? 0.0013 : 0.003, 10, 56)
    mesh(group, rim, dark, p.x, 0, p.z).rotation.x = -Math.PI / 2
    if (mode === 8) continue
    // Leather pocket shield wraps the outer half of the opening.
    const shield = new T.Shape()
    const outer = p.z === 0 ? t.rail - 0.026 : t.end - 0.011
    const sweep = p.z === 0 ? 1.55 : 1.82
    shield.absarc(0, 0, outer, -sweep, sweep, false)
    shield.absarc(0, 0, p.r + 0.001, sweep, -sweep, true)
    shield.closePath()
    const cap = new T.ExtrudeGeometry(shield, {
      depth: H + 0.048,
      bevelThickness: 0.003,
      bevelSize: 0.002,
      bevelSegments: 3,
    })
    cap.rotateX(-Math.PI / 2)
    const angle = -Math.atan2(p.z === 0 ? 0 : Math.sign(p.z), Math.sign(p.x))
    mesh(group, cap, leather, p.x, -0.05, p.z).rotation.y = angle
    for (const r of [p.r + 0.006, outer - 0.009]) {
      const trim = mesh(
        group,
        new T.TorusGeometry(r, 0.0017, 6, 48, 2 * sweep - 0.1),
        brass,
        p.x,
        H + 0.001,
        p.z,
      )
      trim.rotation.order = 'YXZ'
      trim.rotation.x = -Math.PI / 2
      trim.rotation.y = angle - sweep + 0.05
    }
  }
  const sheet = new T.ShapeGeometry(bed, 32),
    pos = sheet.attributes.position
  for (let i = 0; i < pos.count; i++)
    sheet.attributes.uv.setXY(i, pos.getX(i) / (2 * u) + 0.5, pos.getY(i) / (2 * v) + 0.5)
  const felt = new T.MeshStandardMaterial({ map: cloth(mode), roughness: 1 })
  mesh(group, sheet, felt).rotation.x = -Math.PI / 2
  const rubber = mat(mode === 8 ? 0x09765e : 0x156996, 0.95)
  rubber.side = T.DoubleSide
  rails.forEach((chain) => {
    const side = Math.abs(chain[0].x) > X
    const outline = chain.map((p) => new T.Vector2(p.x, -p.z))
    if (mode === 9)
      for (const p of [chain[chain.length - 1], chain[0]]) {
        outline.push(
          new T.Vector2(
            side ? Math.sign(p.x) * (X + 0.054) : p.x,
            side ? -p.z : -Math.sign(p.z) * (Z + 0.054),
          ),
        )
      }
    const shape = new T.Shape(outline)
    const g = new T.ExtrudeGeometry(shape, {
      depth: H - 0.014,
      bevelSize: 0.003,
      bevelOffset: mode === 8 ? -0.003 : 0,
      bevelThickness: 0.005,
      bevelSegments: 4,
    })
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const delta = Math.max(0, H - 0.016 - p.getZ(i)) * 0.27
      if (side) p.setX(i, p.getX(i) + Math.sign(p.getX(i)) * delta)
      else p.setY(i, p.getY(i) + Math.sign(p.getY(i)) * delta)
    }
    g.computeVertexNormals()
    mesh(group, g, rubber, 0, 0.009, 0).rotation.x = -Math.PI / 2
  })
  const start = mode === 8 ? sideJoin : 0.103,
    end = mode === 8 ? cornerJoin : 0.087
  const woodInset = mode === 8 ? backing - 0.002 : 0.046
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      const len = Z - start - end
      const mid = b * (start + len / 2)
      box(
        group,
        wood,
        t.rail - woodInset,
        0.117,
        len,
        (a * (W + X + woodInset)) / 2,
        H - 0.0585,
        mid,
        0.009,
      )
      for (const offset of [0.012, t.rail - 0.055]) {
        box(group, brass, 0.002, 0.001, len - 0.015, a * (W - offset), H, mid)
      }
      for (const offset of [0.01, 0.04])
        box(group, brass, 0.002, 0.003, len - 0.02, a * W, -offset, mid)
      for (const i of [1, 2, 3]) {
        const gem = box(
          group,
          pearl,
          0.011,
          0.0018,
          0.011,
          a * (X + 0.094),
          H,
          (b * i * Z) / 4,
          0.0007,
        )
        gem.rotation.y = Math.PI / 4
      }
    }
    const tail = box(
      group,
      wood,
      t.end - 0.046,
      0.117,
      2 * X - (mode === 8 ? 2 * cornerJoin : 0.16),
      0,
      H - 0.0585,
      (a * (L + Z + 0.046)) / 2,
      0.009,
    )
    tail.rotation.y = Math.PI / 2
    for (const off of [0.011, t.end - 0.055])
      box(group, brass, 2 * X - 0.18, 0.001, 0.002, 0, H, a * (L - off))
    for (const i of [-1, 1])
      box(group, pearl, 0.011, 0.0018, 0.011, (i * X) / 2, H, a * (Z + 0.09)).rotation.y =
        Math.PI / 4
    const logo = canvas(512, 96, (c) => {
      c.fillStyle = '#231a15'
      c.fillRect(0, 0, 512, 96)
      c.strokeStyle = c.fillStyle = '#ebc688'
      c.lineWidth = 6
      c.strokeRect(0, 0, 512, 96)
      c.font = 'bold 66px Microsoft YaHei, sans-serif'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillText('菜 鸟 桌 球', 256, 48)
    })
    const plate = mesh(
      group,
      new T.PlaneGeometry(0.18, 0.034),
      new T.MeshBasicMaterial({ map: logo }),
      0,
      H + 0.001,
      a * (Z + 0.094),
    )
    plate.rotation.x = -Math.PI / 2
    if (a < 0) plate.rotateZ(Math.PI)
  }
  return group
}
export function cue() {
  const g = new T.Group()
  const shaft = mat('#eac28d', 0.43)
  shaft.map = canvas(64, 512, (c) => {
    c.fillStyle = '#fcecd9'
    c.fillRect(0, 0, 64, 512)
    for (let i = 0; i < 35; i++) {
      c.fillStyle = 'rgba(115,55,12,.12)'
      c.fillRect(i * 1.9, 0, 0.6, 512)
    }
  })
  const ivory = mat(0xfff6de),
    black = mat(0x161416, 0.23),
    gold = mat(0xd1a264, 0.24, 0.6)
  function piece(start: number, end: number, r: number, r2: number, m: T.Material) {
    mesh(g, new T.CylinderGeometry(r2, r, end - start, 32), m, 0, 0, (start + end) / 2).rotation.x =
      Math.PI / 2
  }
  const finishes = [mat(0x276e85), black, ivory, shaft, black]
  cueSections.forEach(([start, end, r, r2], i) => piece(start, end, r, r2, finishes[i]))
  for (const p of cueBands) piece(p, p + 0.005, bandRadius(p), bandRadius(p), gold)
  return g
}
