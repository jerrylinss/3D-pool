import * as T from 'three'
import { color, type Mode } from '../model'

export function canvas(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return map
}
let seed = 77
export function rand() {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}
function grain(c: CanvasRenderingContext2D, strength: number, weave = false) {
  const { width: w, height: h } = c.canvas,
    pixels = c.getImageData(0, 0, w, h)
  for (let i = 0; i < w * h; i++) {
    const d =
      (rand() - 0.5) * strength + (weave ? (i % 2 === 0 ? 1 : -1) * Math.sin((i / w) * 2.1) * 5 : 0)
    for (let j = 0; j < 3; j++) pixels.data[i * 4 + j] += d
  }
  c.putImageData(pixels, 0, 0)
}
export function cloth(mode: Mode) {
  return canvas(1024, 2048, (c) => {
    const pool = c.createRadialGradient(512, 970, 50, 512, 970, 1180)
    pool.addColorStop(0, mode === 8 ? '#0caeb9' : '#228bc7')
    pool.addColorStop(0.8, mode === 8 ? '#0394a2' : '#0b72a7')
    pool.addColorStop(1, mode === 8 ? '#007482' : '#0d608d')
    c.fillStyle = pool
    c.fillRect(0, 0, 1024, 2048)
    // Cloth extends 46 mm beyond the rubber on all sides.
    c.strokeStyle = 'rgba(222,254,255,.36)'
    c.lineWidth = 1.2
    c.beginPath()
    c.moveTo(35, 1518)
    c.lineTo(989, 1518)
    c.stroke()
    for (const y of [530, 1518]) {
      c.fillStyle = '#073847'
      c.beginPath()
      c.arc(512, y, 6, 0, Math.PI * 2)
      c.fill()
      c.fillStyle = '#f7eed1'
      c.beginPath()
      c.arc(512, y, 1.5, 0, Math.PI * 2)
      c.fill()
    }
    for (let i = 0; i < 4; i++) {
      c.save()
      if (i % 2) c.translate(1024, 2048), c.rotate(Math.PI)
      if (i >= 2) c.transform(0, 1, 1, 0, 0, 0)
      const g = c.createLinearGradient(0, 31, 0, 74)
      g.addColorStop(0, 'rgba(0,20,20,.8)')
      g.addColorStop(0.3, 'rgba(0,15,15,.29)')
      g.addColorStop(1, 'transparent')
      c.fillStyle = g
      c.fillRect(0, 0, 2048, 74)
      c.restore()
    }
    grain(c, 25, true)
  })
}
export function timber() {
  const t = canvas(256, 1024, (c) => {
    c.fillStyle = '#603423'
    c.fillRect(0, 0, 256, 1024)
    for (let i = 0; i < 1700; i++) {
      const x = rand() * 260,
        y = rand() * 1300 - 600
      c.lineWidth = rand() * 2.2
      c.strokeStyle = rand() > 0.52 ? 'rgba(246,169,82,.09)' : 'rgba(20,3,2,.17)'
      c.beginPath()
      c.moveTo(x, y)
      c.bezierCurveTo(x + 6, y + 250, x - 9, y + 550, x + rand() * 6, y + 905)
      c.stroke()
    }
    grain(c, 10)
  })
  t.wrapS = t.wrapT = T.RepeatWrapping
  return t
}
export function sphereSkin(n: number) {
  return canvas(512, 256, (c) => {
    c.fillStyle = '#fff9ec'
    c.fillRect(0, 0, 512, 256)
    if (n === 0) {
      c.fillStyle = '#bc2722'
      for (let x = 0; x <= 512; x += 128) {
        c.beginPath()
        c.arc(x, 128, 6, 0, 7)
        c.fill()
      }
      c.fillRect(0, 0, 512, 6)
      c.fillRect(0, 250, 512, 6)
      return
    }
    c.fillStyle = color(n)
    c.fillRect(0, n > 8 ? 76 : 0, 512, n > 8 ? 104 : 256)
    for (const x of [128, 384]) {
      c.fillStyle = '#fff9ec'
      c.beginPath()
      c.arc(x, 128, 33, 0, 7)
      c.fill()
      c.fillStyle = '#11121a'
      c.font = '900 ' + (n > 9 ? 42 : 49) + 'px Arial'
      c.textAlign = 'center'
      c.fillText(String(n), x, 145)
      if (n === 6 || n === 9) c.fillRect(x - 9, 148, 18, 2)
    }
  })
}
export function studio() {
  const env = canvas(1024, 512, (c) => {
    c.fillStyle = '#171718'
    c.fillRect(0, 0, 1024, 512)
    for (let i = 0; i < 8; i++) {
      c.fillStyle = '#ffcb8c'
      c.fillRect(128 * i + 26, 192, 7, 58)
      c.fillStyle = '#fffdf3'
      c.fillRect(128 * i + 8, 85, 94, 35)
    }
    c.fillRect(0, 0, 1024, 47)
  })
  env.mapping = T.EquirectangularReflectionMapping
  return env
}
export function shadow() {
  return canvas(128, 128, (c) => {
    const grad = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    for (const [r, a] of [
      [0, 0.96],
      [0.35, 0.75],
      [0.55, 0.32],
      [0.8, 0.08],
      [1, 0],
    ])
      grad.addColorStop(r, 'rgba(0,9,10,' + a + ')')
    c.fillStyle = grad
    c.fillRect(0, 0, 128, 128)
  })
}
