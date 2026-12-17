import * as T from 'three'
import { box, mat, mesh } from './table'
import { canvas, rand, shadow } from './materials'

export function room() {
  const g = new T.Group()
  const floor = canvas(1536, 1536, (c) => {
    for (let i = 0; i < 48; i++) {
      for (let j = -1; j < 7; j++) {
        const x = i * 32,
          y = j * 256 + (i % 3) * 83
        c.fillStyle = 'hsl(23,24%,' + (18 + rand() * 9) + '%)'
        c.fillRect(x, y, 32, 256)
        for (let k = 0; k < 250; k++) {
          c.fillStyle = rand() > 0.5 ? '#08030019' : '#ebbc8411'
          c.fillRect(x + rand() * 32, y + rand() * 180, 0.7, rand() * 74)
        }
        c.strokeStyle = '#100901aa'
        c.strokeRect(x, y, 32, 256)
      }
    }
    const pool = c.createRadialGradient(768, 768, 140, 768, 768, 800)
    pool.addColorStop(0, '#10090600')
    pool.addColorStop(0.6, '#0d090468')
    pool.addColorStop(1, '#090706de')
    c.fillStyle = pool
    c.fillRect(0, 0, 1536, 1536)
  })
  mesh(
    g,
    new T.PlaneGeometry(9, 9),
    new T.MeshBasicMaterial({ map: floor }),
    0,
    -0.802,
    0,
  ).rotation.x = -Math.PI / 2
  const shade = new T.MeshBasicMaterial({ map: shadow(), transparent: true, depthWrite: false })
  mesh(g, new T.PlaneGeometry(3.6, 5.7), shade, 0, -0.799, 0).rotation.x = -Math.PI / 2
  const gold = mat(0xa7753a, 0.38, 0.72),
    walnut = mat(0x2b1b16),
    dark = mat(0x100f0e),
    leather = mat(0x371e18, 0.5)
  const glow = new T.MeshBasicMaterial({ color: 0xffdf9b })
  const halo = canvas(128, 128, (c) => {
    const light = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    light.addColorStop(0, '#ffdf93c9')
    light.addColorStop(0.28, '#ffa54752')
    light.addColorStop(1, '#ff8b1d00')
    c.fillStyle = light
    c.fillRect(0, 0, 128, 128)
  })
  const panel = canvas(2048, 768, (c) => {
    c.fillStyle = '#17211e'
    c.fillRect(0, 0, 2048, 768)
    for (let i = 0; i < 8; i++) {
      c.lineWidth = 4
      c.strokeStyle = '#090f0e'
      c.strokeRect(i * 256, 0, 256, 765)
      c.lineWidth = 2
      c.strokeStyle = '#60462c'
      c.strokeRect(i * 256 + 13, 17, 230, 728)
      c.fillStyle = '#211813'
      c.fillRect(i * 256 + 1, 531, 254, 237)
      for (let j = 0; j < 16; j++) {
        c.fillStyle = '#0f0a09'
        c.fillRect(i * 256 + j * 16, 535, 4, 234)
      }
    }
    for (const x of [384, 1664]) {
      const p = c.createRadialGradient(x, 347, 0, x, 347, 320)
      p.addColorStop(0, '#ffb550cb')
      p.addColorStop(0.32, '#e1862d4d')
      p.addColorStop(1, '#8e471500')
      c.fillStyle = p
      c.fillRect(x - 320, 0, 640, 768)
    }
  })
  for (let i = 0; i < 4; i++) {
    const wall = new T.Group()
    g.add(wall)
    wall.rotation.y = (i * Math.PI) / 2
    mesh(wall, new T.PlaneGeometry(8, 3), new T.MeshBasicMaterial({ map: panel }), 0, 0.7, -4)
    for (const y of [0.13, -0.71]) box(wall, walnut, 8, 0.08, 0.07, 0, y, -3.97, 0.01)
    box(wall, gold, 8, 0.008, 0.075, 0, 0.18, -3.97)
    for (const a of [-1, 1]) {
      const x = a * 2.5
      box(wall, gold, 0.12, 0.55, 0.09, x, 0.79, -3.94, 0.03)
      box(wall, glow, 0.075, 0.39, 0.08, x, 0.79, -3.86, 0.028)
      const sconce = new T.PointLight(0xffb060, 1.5, 2.8)
      sconce.position.set(x, 0.67, -3.62)
      wall.add(sconce)
      if (i % 2 === 0) {
        box(wall, walnut, 2.4, 0.27, 0.8, x, -0.626, -3.48, 0.04)
        box(wall, leather, 2.35, 0.66, 0.29, x, -0.124, -3.75, 0.071)
        for (let k = -4; k <= 4; k++)
          box(wall, leather, 0.251, 0.57, 0.14, x + k * 0.251, -0.103, -3.58, 0.06)
        for (const b of [-1, 1]) {
          box(wall, leather, 1.11, 0.16, 0.67, x + b * 0.561, -0.426, -3.34, 0.065)
          box(wall, leather, 0.144, 0.4, 0.88, x + b * 1.15, -0.35, -3.43, 0.06)
        }
        mesh(wall, new T.CylinderGeometry(0.29, 0.29, 0.041, 48), walnut, x, -0.23, -2.71)
        mesh(wall, new T.CylinderGeometry(0.027, 0.065, 0.55, 24), gold, x, -0.52, -2.71)
        mesh(wall, new T.CylinderGeometry(0.18, 0.19, 0.04, 32), gold, x, -0.78, -2.71)
        mesh(wall, new T.PlaneGeometry(1.36, 1.17), shade, x, -0.797, -2.71).rotation.x =
          -Math.PI / 2
        mesh(wall, new T.PlaneGeometry(3.9, 1.98), shade, x, -0.798, -3.42).rotation.x =
          -Math.PI / 2
        mesh(wall, new T.CylinderGeometry(0.072, 0.084, 0.021, 32), gold, x, -0.2, -2.71)
        mesh(wall, new T.CylinderGeometry(0.012, 0.019, 0.22, 20), gold, x, -0.085, -2.71)
        mesh(wall, new T.CylinderGeometry(0.078, 0.118, 0.115, 32), glow, x, 0.047, -2.71)
        mesh(wall, new T.CylinderGeometry(0.082, 0.083, 0.01, 32), gold, x, 0.105, -2.71)
        const haze = new T.Sprite(
          new T.SpriteMaterial({
            map: halo,
            blending: T.AdditiveBlending,
            transparent: true,
            depthWrite: false,
          }),
        )
        haze.position.set(x, 0.025, -2.7)
        haze.scale.setScalar(0.87)
        wall.add(haze)
        const lamp = new T.PointLight(0xffad50, 0.4, 1.43)
        lamp.position.set(x, -0.012, -2.71)
        wall.add(lamp)
      }
    }
    if (i % 2 === 1) {
      for (const y of [-0.58, 0.63]) box(wall, walnut, 1.12, 0.1, 0.18, 0, y, -3.87)
      for (let k = -4; k <= 4; k++) {
        mesh(
          wall,
          new T.CylinderGeometry(0.009, 0.016, 1.5, 12),
          mat(0xc19a66),
          k * 0.11,
          0.19,
          -3.83,
        )
        mesh(wall, new T.CylinderGeometry(0.016, 0.017, 0.61, 12), dark, k * 0.11, -0.26, -3.83)
      }
    }
  }
  const before = g.children.length
  const frame = mat(0x151414, 0.28, 0.44)
  box(g, frame, 1.1, 0.086, 2.18, 0, 1.655, 0, 0.03)
  box(g, gold, 1.105, 0.008, 2.185, 0, 1.63, 0)
  box(g, new T.MeshBasicMaterial({ color: 0xfff5de }), 1.025, 0.01, 2.1, 0, 1.61, 0)
  for (const a of [-1, 1])
    for (const b of [-1, 1]) box(g, frame, 0.01, 0.65, 0.01, a * 0.42, 1.94, b * 0.92)
  g.children.slice(before).forEach((o) => (o.name = 'lamp'))
  return g
}
