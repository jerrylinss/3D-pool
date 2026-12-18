import * as T from 'three'
import { clamp } from '../model'
import { canvas } from './materials'

// A soft amber glow with an ivory, four-point glint. Share the texture
// and geometry across pockets, creating meshes only when a ball drops.
function glint() {
  return canvas(96, 96, (ctx) => {
    ctx.translate(48, 48)
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 48)
    halo.addColorStop(0, '#fff5a9')
    halo.addColorStop(0.3, '#ffb62b88')
    halo.addColorStop(1, '#ff9b0900')
    ctx.fillStyle = halo
    ctx.fillRect(-48, -48, 96, 96)
    ctx.beginPath()
    ctx.moveTo(0, -46)
    for (let i = 0; i < 4; i++) {
      ctx.bezierCurveTo(4, -9, 9, -4, 46, 0)
      ctx.rotate(Math.PI / 2)
    }
    ctx.fillStyle = '#fff6c8'
    ctx.fill()
  })
}

export function pocketStars(scene: T.Scene) {
  let texture: T.Texture | undefined
  const plane = new T.PlaneGeometry()
  function createBurst() {
    texture ??= glint()
    const group = new T.Group()
    const sparks = Array.from({ length: 7 }, (_, i) => {
      const material = new T.MeshBasicMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        color: i % 2 ? 0xffce63 : 0xffffff,
      })
      const star = new T.Mesh(plane, material)
      group.add(star)
      return star
    })
    scene.add(group)
    return { group, sparks, age: 0 }
  }
  const pool: ReturnType<typeof createBurst>[] = []
  function burst(x: number, z: number) {
    let event = pool.find((b) => !b.group.visible)
    if (!event) {
      event = createBurst()
      pool.push(event)
    }
    event.age = 0
    event.group.position.set(x, 0.05, z)
    event.group.visible = true
  }
  function update(dt: number, camera: T.PerspectiveCamera, height: number) {
    for (const event of pool) {
      const { group, sparks } = event
      if (!group.visible) continue
      event.age += dt
      if (event.age >= 0.7) {
        group.visible = false
        continue
      }
      const distance = camera.position.distanceTo(group.position)
      const pixel = (2 * distance * Math.tan(T.MathUtils.degToRad(camera.fov / 2))) / height
      const size = clamp(pixel * 23, 0.028, 0.12)
      sparks.forEach((star, i) => {
        const t = event.age - i * 0.025
        star.visible = t > 0 && t < 0.55
        if (!star.visible) return
        const a = i * 2.4
        const radius = i === 0 ? 0 : 0.02 + t * 0.21
        const rise = t * (0.56 - (i % 3) * 0.09 - 0.65 * t)
        star.position.set(Math.cos(a) * radius, rise, Math.sin(a) * radius)
        star.quaternion.copy(camera.quaternion)
        star.rotateZ(a + t * 1.5)
        const fade = Math.sin((Math.PI * t) / 0.55)
        star.scale.setScalar(size * (i % 2 ? 0.7 : 1) * Math.sqrt(fade))
        star.material.opacity = Math.min(1, fade * 1.5)
      })
    }
  }
  function clear() {
    for (const { group } of pool) group.visible = false
  }
  return { burst, update, clear }
}
