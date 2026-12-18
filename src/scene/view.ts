import * as T from 'three'
import { clamp, R, type Point, type Table } from '../model'
import { cuePosition, DEFAULT_LIFT, type CuePose } from '../cue'
import type { Match } from '../game'
import { trace, STEP } from '../physics'
import { mesh, table, cue } from './table'
import { room } from './room'
import { shadow, sphereSkin, studio } from './materials'
import { pocketStars } from './stars'

import {
  CameraRig,
  DEFAULT_PITCH,
  DEFAULT_ORBIT_PITCH,
  aimLens,
  aimPose,
  orbitDistance,
  orbitPan,
  orbitPose,
} from './camera'
export function controls() {
  return {
    angle: 0,
    zoom: 1,
    orbitPitch: DEFAULT_ORBIT_PITCH,
    pitch: DEFAULT_PITCH,
    view: 'aim' as 'aim' | 'orbit' | 'top',
    orbit: 0,
    lift: DEFAULT_LIFT,
    placement: null as Point | null,
    locked: false,
    delivering: false,
    power: 0,
    spin: { x: 0, z: 0 },
    guide: 0,
    quality: 2,
    dragging: false,
    swing: 'idle' as 'idle' | 'draw' | 'armed' | 'hit',
    back: 0,
    focus: { x: 0, z: 0 },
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
  const stars = pocketStars(scene)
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
  // From both shooting cameras the cue is in front of the table.
  // Give it its own depth range so a level shaft drawn across a raised
  // rail or pocket rim remains continuous, including on the backswing.
  stick.renderOrder = 1
  // A raised butt can pass directly through the line of sight. Fade only
  // the near part of the shaft without moving the player's eye or the tip.
  const fadeDepth = { value: 0 }
  const shaftFade = { value: 0 }
  stick.traverse((part) => {
    if (!(part instanceof T.Mesh)) return
    const material = part.material as T.MeshStandardMaterial
    material.transparent = true
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         gl_Position.z = 0.5 * (gl_Position.z - gl_Position.w);`,
      )
      shader.uniforms.cueFadeDepth = fadeDepth
      shader.uniforms.cueTip = { value: stick.position }
      shader.uniforms.shaftFade = shaftFade
      shader.fragmentShader =
        'uniform float cueFadeDepth, shaftFade; uniform vec3 cueTip;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `if(cueFadeDepth>0.0){
          float visible=smoothstep(cueFadeDepth*.72,cueFadeDepth,vViewPosition.z);
          if(visible<.001)discard;
          diffuseColor.a*=visible;
        }
        if(shaftFade>0.0){
          vec3 tipView=(viewMatrix*vec4(cueTip,1.0)).xyz;
          float along=length(vViewPosition+tipView);
          diffuseColor.a*=1.0-shaftFade*smoothstep(.04,.14,along);
        }
        #include <opaque_fragment>`,
        )
    }
  })
  const club = room()
  scene.add(ceiling, key, fill, light, stick, club)
  const surfaces = new Map<Table, T.Group>()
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
  const previewRing = mesh(
    scene,
    new T.RingGeometry(R * 1.4, R * 1.72, 64),
    new T.MeshBasicMaterial({ color: 0xffd487 }),
  )
  previewRing.rotation.x = -Math.PI / 2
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
    const bounds = canvas.getBoundingClientRect()
    ray.setFromCamera(
      new T.Vector2(
        ((x - bounds.left) / bounds.width) * 2 - 1,
        1 - ((y - bounds.top) / bounds.height) * 2,
      ),
      camera,
    )
    return ray.ray.intersectPlane(plane, new T.Vector3())
  }
  let width = 0,
    height = 0,
    quality = -1
  const eye = new T.Vector3(),
    look = new T.Vector3(),
    up = new T.Vector3()
  const rig = new CameraRig()
  let oldBalls: Match['balls'] | undefined, lastMode: Table | undefined
  function frame(dt: number, pose: CuePose | null) {
    if (lastMode !== game.table) {
      lastMode = game.table
      if (!surfaces.has(lastMode)) {
        const t = table(lastMode)
        surfaces.set(lastMode, t)
        scene.add(t)
      }
      surfaces.forEach((s, m) => (s.visible = m === game.table))
    }
    if (width !== canvas.clientWidth || height !== canvas.clientHeight || quality !== c.quality) {
      width = canvas.clientWidth
      height = canvas.clientHeight
      if (!width || !height) return
      quality = c.quality
      const pixels = [900000, 2000000, 4000000][quality]
      renderer.setPixelRatio(
        Math.min(devicePixelRatio, [0.8, 1.45, 2][quality], Math.sqrt(pixels / (width * height))),
      )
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
    // The pending position is visual only, even if the cue ball was pocketed.
    const pending = game.hand && c.placement
    previewRing.visible = !!pending
    if (pending) {
      const { sphere, under } = spheres[0]
      sphere.visible = under.visible = true
      sphere.position.set(pending.x, R, pending.z)
      under.position.set(pending.x, 0.00045, pending.z)
      previewRing.position.set(pending.x, R, pending.z)
    }
    const b = game.balls[0]
    const a = c.angle
    const top = c.view === 'top' || !!game.hand
    const orbit = c.view === 'orbit' || game.moving
    const narrow = Math.max(1, (orbit ? 1.28 : 0.94) / camera.aspect)
    const targetFov = top || orbit ? 48 : aimLens.fov
    if (top) {
      const wide = camera.aspect > 1.15
      const dist = wide
        ? Math.max(2.81, 3.85 / camera.aspect)
        : Math.max(4.28, 2.18 / camera.aspect)
      eye.set(0, dist, 0)
      look.set(0, 0, 0)
    } else if (orbit) {
      const d = orbitDistance(c.moveZ, c.zoom, narrow)
      orbitPose(c.focus, c.orbit, c.orbitPitch, d, eye, look)
    } else {
      aimPose(b, a, c.pitch, c.zoom, narrow, eye, look)
    }
    eye.x = clamp(eye.x, -3.45, 3.45)
    eye.z = clamp(eye.z, -3.19, 3.19)
    if (top) up.set(camera.aspect > 1.15 ? -1 : 0, 0, camera.aspect > 1.15 ? 0 : -1)
    else up.set(0, 1, 0)
    rig.update(
      camera,
      eye,
      look,
      up,
      top ? targetFov : Math.min(82, targetFov * Math.pow(narrow, 0.53)),
      top ? 'top' : game.moving ? 'follow' : c.view,
      dt,
    )
    // Hide overhead fixture when the camera is above it.
    club.children.forEach((o) => {
      if (o.name === 'lamp') o.visible = camera.position.y < 1.53
    })
    stick.visible = !!pose && c.view !== 'orbit'
    if (stick.visible && pose) {
      const tip = cuePosition(pose, c.back)
      stick.position.set(tip.x, tip.y, tip.z)
      stick.rotation.order = 'YXZ'
      stick.rotation.y = -a
      stick.rotation.x = (-pose.lift * Math.PI) / 180
      shaftFade.value = 0.75 * T.MathUtils.smoothstep(pose.lift - (top ? 76 : c.pitch), 0, 8)
      fadeDepth.value = top
        ? 0
        : camera.position.distanceTo(stick.position) *
          (1 - T.MathUtils.smoothstep(Math.abs(c.pitch - pose.lift), 1, 7))
    }
    guides.forEach((l) => (l.visible = false))
    ring.visible = false
    if (pose && stick.visible && c.guide) {
      const yaw = a - 0.018 * pose.spin.x,
        dir = { x: Math.sin(yaw), z: -Math.cos(yaw) }
      const p = trace(b, dir, game.balls, game.table)
      line(0, b, p)
      ring.visible = true
      ring.position.set(p.x, R, p.z)
      if (p.id > 0) {
        const target = game.balls.find((o) => o.id === p.id)!
        const next = trace(target, p.normal, game.balls, game.table, p.id)
        const len = Math.min(next.distance, c.guide === 2 ? 3 : 0.24)
        line(1, target, { x: target.x + len * p.normal.x, z: target.z + len * p.normal.z })
      } else if (p.id === -1 && c.guide === 2) {
        const n = p.normal,
          dot = 2 * (n.x * dir.x + n.z * dir.z)
        const next = trace(
          p,
          { x: dir.x - dot * n.x, z: dir.z - dot * n.z },
          game.balls,
          game.table,
        )
        line(2, p, next)
      }
    }
    stars.update(dt, camera, height)
    renderer.render(scene, camera)
  }
  return {
    stars,
    rotate,
    frame,
    pick,
    startPan: () => orbitPan(c.focus, eye, look, camera.fov, height),
    strokeAxis() {
      const tip = stick.position.clone().project(camera)
      const butt = stick.localToWorld(new T.Vector3(0, 0, 1)).project(camera)
      const x = (butt.x - tip.x) * width,
        y = (tip.y - butt.y) * height
      const len = Math.hypot(x, y) || 1
      return { x: x / len, y: y / len }
    },
    destroy() {
      dispose(scene)
      scene.environment?.dispose()
      renderer.dispose()
    },
  }
}
