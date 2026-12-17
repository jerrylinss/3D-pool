import * as T from 'three'
import { clamp, R, type Point, type Mode } from '../model'
import { REST_GAP } from '../stroke'
import type { Match } from '../game'
import { trace, STEP } from '../physics'
import { mesh, table, cue } from './table'
import { room } from './room'
import { shadow, sphereSkin, studio } from './materials'

export const DEFAULT_PITCH = 28
export function controls() {
  return {
    angle: 0,
    zoom: 1,
    height: 1,
    pitch: DEFAULT_PITCH,
    view: 'aim' as 'aim' | 'orbit' | 'top',
    orbit: 0,
    lift: 4,
    power: 75,
    spin: { x: 0, z: 0 },
    guide: 1,
    quality: 1,
    dragging: false,
    swing: 'idle' as 'idle' | 'draw' | 'armed' | 'hit',
    back: 0,
    moveX: 0,
    moveZ: 0,
  }
}
export type Controls = ReturnType<typeof controls>
function dispose(root: T.Object3D) {
  const assets = new Set<T.BufferGeometry | T.Material | T.Texture>()
  root.traverse((o) => {
    if (o instanceof T.Mesh) {
      assets.add(o.geometry)
      assets.add(o.material)
      if (o.material.map) assets.add(o.material.map)
    }
  })
  assets.forEach((a) => a.dispose())
}
export function createView(canvas: HTMLCanvasElement, game: Match, c: Controls) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(43, 1, 0.008, 24)
  scene.background = new T.Color(0x100e0d)
  scene.environment = studio()
  scene.environmentIntensity = 0.42
  const ceiling = new T.HemisphereLight(0xfffaf3, 0x524b41, 1.13)
  const key = new T.DirectionalLight(0xfff6e8, 1.44)
  key.position.set(1, 6, -2)
  const fill = new T.DirectionalLight(0xfff4e0, 0.74)
  fill.position.set(-3, 5, 2)
  const light = new T.PointLight(0xfff6ed, 1.6, 2.55)
  light.position.y = 1.48
  const stick = cue()
  const club = room()
  scene.add(ceiling, key, fill, light, stick, club)
  const surfaces = new Map<Mode, T.Group>()
  const shade = shadow()
  const spheres = Array.from({ length: 16 }, (_, id) => {
    const paint = new T.MeshPhysicalMaterial({
      map: sphereSkin(id),
      roughness: 0.19,
      clearcoat: 1,
      clearcoatRoughness: 0.11,
      envMapIntensity: 1,
    })
    const sphere = mesh(scene, new T.SphereGeometry(R, 48, 32), paint)
    const under = mesh(
      scene,
      new T.PlaneGeometry(R * 3.4, R * 3.4),
      new T.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false }),
    )
    under.rotation.x = -Math.PI / 2
    return { sphere, under }
  })
  const guideMaterial = new T.MeshBasicMaterial({
    color: 0xfffbe1,
    transparent: true,
    opacity: 0.84,
    depthWrite: false,
  })
  const ring = mesh(scene, new T.RingGeometry(R - 0.0013, R + 0.0008, 56), guideMaterial)
  ring.rotation.x = -Math.PI / 2
  const guides = Array.from({ length: 3 }, () =>
    mesh(scene, new T.CylinderGeometry(0.00135, 0.00135, 1, 8), guideMaterial),
  )
  function line(index: number, a: Point, b: Point) {
    const l = guides[index]
    l.visible = true
    l.position.set((a.x + b.x) / 2, R, (a.z + b.z) / 2)
    l.scale.y = Math.hypot(a.x - b.x, a.z - b.z)
    l.rotation.order = 'YXZ'
    l.rotation.x = Math.PI / 2
    l.rotation.y = Math.atan2(a.x - b.x, a.z - b.z)
  }
  const q = new T.Quaternion(),
    axis = new T.Vector3()
  function rotate() {
    for (const b of game.balls)
      if (!b.down) {
        axis.set(b.wx, b.wy, b.wz)
        const w = axis.length()
        if (w)
          spheres[b.id].sphere.quaternion.premultiply(
            q.setFromAxisAngle(axis.normalize(), w * STEP),
          )
      }
  }
  const ray = new T.Raycaster(),
    plane = new T.Plane(new T.Vector3(0, 1, 0), -R)
  function pick(x: number, y: number) {
    ray.setFromCamera(new T.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), camera)
    return ray.ray.intersectPlane(plane, new T.Vector3())
  }
  let width = 0,
    height = 0,
    quality = -1
  const eye = new T.Vector3(),
    look = new T.Vector3(),
    center = new T.Vector3()
  const up = new T.Vector3()
  let initialized = false,
    oldBalls: Match['balls'] | undefined,
    lastMode: Mode | undefined
  function frame(dt: number) {
    if (lastMode !== game.mode) {
      lastMode = game.mode
      if (!surfaces.has(lastMode)) {
        const t = table(lastMode)
        surfaces.set(lastMode, t)
        scene.add(t)
      }
      surfaces.forEach((s, m) => (s.visible = m === game.mode))
    }
    if (width !== innerWidth || height !== innerHeight || quality !== c.quality) {
      width = innerWidth
      height = innerHeight
      quality = c.quality
      renderer.setPixelRatio(Math.min(devicePixelRatio, [0.8, 1.45, 2][quality]))
      renderer.setSize(width, height, false)
      camera.aspect = width / height
    }
    if (oldBalls !== game.balls) {
      oldBalls = game.balls
      spheres.forEach(({ sphere, under }, i) => {
        sphere.visible = under.visible = false
        sphere.rotation.set(
          -0.48 + (i % 3) * 0.13,
          ((i % 5) - 2) * 0.28,
          i === 0 ? 1.3 : ((i % 3) - 1) * 0.41,
        )
      })
    }
    for (const b of game.balls) {
      const { sphere, under } = spheres[b.id]
      sphere.visible = b.down < 0.68
      under.visible = b.down === 0
      sphere.position.set(b.x, R - 0.23 * b.down * b.down, b.z)
      under.position.set(b.x, 0.00045, b.z)
    }
    const b = game.balls[0],
      x = b.x,
      z = b.z
    const a = c.angle,
      f = { x: Math.sin(a), z: -Math.cos(a) },
      v = { x: -f.z, z: f.x }
    const top = c.view === 'top' || !!game.hand
    const orbit = c.view === 'orbit' || game.moving
    const narrow = Math.max(1, 1.28 / camera.aspect)
    // Pull back gently as the eye rises so distant targets stay below the HUD.
    const rise = Math.max(0, c.pitch - DEFAULT_PITCH)
    const targetFov = top || orbit ? 48 : 36.5 + rise * 0.39
    const k = initialized ? 1 - Math.exp(-dt * 11) : 1
    if (top) {
      const wide = camera.aspect > 1.15
      const dist = wide
        ? Math.max(2.81, 3.85 / camera.aspect)
        : Math.max(4.28, 2.18 / camera.aspect)
      eye.set(0, dist, 0)
      look.set(0, 0, 0)
    } else if (orbit) {
      const angle = c.orbit
      const d = clamp((2.74 + c.moveZ) * c.zoom * Math.sqrt(narrow), 1.09, 3.52)
      eye.set(-Math.sin(angle) * d, clamp(1.35 * c.height, 0.38, 2.12), Math.cos(angle) * d)
      look.set(c.moveX * Math.cos(angle), 0, c.moveX * Math.sin(angle))
    } else {
      // Orbit the eye around the cue ball in the vertical plane of the shot.
      // A constant framing offset keeps the ball visible even at a low pitch.
      const pitch = T.MathUtils.degToRad(c.pitch)
      const radius = (1.63 + 0.018 * rise) * c.zoom * Math.sqrt(narrow)
      const d = Math.min(
        radius * Math.cos(pitch),
        f.x === 0 ? Infinity : (3.45 + Math.sign(f.x) * x) / Math.abs(f.x),
        f.z === 0 ? Infinity : (3.19 + Math.sign(f.z) * z) / Math.abs(f.z),
      )
      eye.set(x - d * f.x, R + d * Math.tan(pitch), z - d * f.z)
      const tilt = pitch - T.MathUtils.degToRad(5.8 + 0.145 * rise)
      look.set(eye.x + Math.cos(tilt) * f.x, eye.y - Math.sin(tilt), eye.z + Math.cos(tilt) * f.z)
    }
    eye.x = clamp(eye.x, -3.45, 3.45)
    eye.z = clamp(eye.z, -3.19, 3.19)
    camera.position.lerp(eye, k)
    center.lerp(look, k)
    camera.fov +=
      ((top ? targetFov : Math.min(82, targetFov * Math.pow(narrow, 0.53))) - camera.fov) * k
    if (top) up.set(camera.aspect > 1.15 ? -1 : 0, 0, camera.aspect > 1.15 ? 0 : -1)
    else up.set(0, 1, 0)
    camera.up.lerp(up, k)
    camera.updateProjectionMatrix()
    camera.lookAt(center)
    initialized = true
    // Hide overhead fixture when the camera is above it.
    club.children.forEach((o) => {
      if (o.name === 'lamp') o.visible = camera.position.y < 1.53
    })
    stick.visible = !game.moving && !game.hand && game.winner < 0 && c.view !== 'orbit'
    if (stick.visible) {
      // Translate along the shaft, including its vertical component, so that
      // the tip and butt stay on one line throughout a draw and return.
      const lift = (c.lift * Math.PI) / 180
      const lateral = c.spin.x * R * 0.5,
        vertical = c.spin.z * R * 0.5
      const gap =
        Math.sqrt(R * R - lateral * lateral - vertical * vertical) +
        (REST_GAP + c.back) * Math.cos(lift)
      stick.position.set(
        x - f.x * gap + v.x * lateral,
        R + vertical + (REST_GAP + c.back) * Math.sin(lift),
        z - f.z * gap + v.z * lateral,
      )
      stick.rotation.order = 'YXZ'
      stick.rotation.y = -a
      stick.rotation.x = -lift
    }
    guides.forEach((l) => (l.visible = false))
    ring.visible = false
    if (stick.visible && c.guide) {
      const yaw = a - 0.018 * c.spin.x,
        dir = { x: Math.sin(yaw), z: -Math.cos(yaw) }
      const p = trace(b, dir, game.balls, game.mode)
      line(0, b, p)
      ring.visible = true
      ring.position.set(p.x, R, p.z)
      if (p.id > 0) {
        const target = game.balls.find((o) => o.id === p.id)!
        const next = trace(target, p.normal, game.balls, game.mode, p.id)
        const len = Math.min(next.distance, c.guide === 2 ? 3 : 0.24)
        line(1, target, { x: target.x + len * p.normal.x, z: target.z + len * p.normal.z })
      } else if (p.id === -1 && c.guide === 2) {
        const n = p.normal,
          dot = 2 * (n.x * dir.x + n.z * dir.z)
        const next = trace(p, { x: dir.x - dot * n.x, z: dir.z - dot * n.z }, game.balls, game.mode)
        line(2, p, next)
      }
    }
    renderer.render(scene, camera)
  }
  return {
    rotate,
    frame,
    pick,
    destroy() {
      dispose(scene)
      scene.environment?.dispose()
      renderer.dispose()
    },
  }
}
