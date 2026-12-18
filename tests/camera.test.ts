import { describe, expect, it } from 'vitest'
import { PerspectiveCamera, Vector3 } from 'three'
import {
  aimLens,
  aimPose,
  CameraRig,
  MIN_PITCH,
  MAX_PITCH,
  limitZoom,
  MIN_ORBIT_MOVE,
  orbitDistance,
  orbitPan,
  orbitPose,
} from '../src/scene/camera'
import { R, D, X, Z } from '../src/model'

describe('瞄准和击球镜头', () => {
  it('观察时横纵平移跟随画面方向，旋转和缩放保留选定的台面位置', () => {
    const eye = new Vector3(),
      look = new Vector3()
    const center = { x: 0, z: 0 }
    orbitPose(center, 0, 26, 0.62, eye, look)
    const pan = orbitPan(center, eye, look, 48, 768)
    const focus = pan(120, 120)
    expect(focus.x).toBeLessThan(0)
    expect(focus.z).toBeLessThan(focus.x)
    const offset = eye.clone().sub(look)
    orbitPose(focus, 0, 26, 0.62, eye, look)
    expect(eye.clone().sub(look).distanceTo(offset)).toBeLessThan(1e-8)
    orbitPose(focus, Math.PI / 2, 26, 1.26, eye, look)
    expect(look.toArray()).toEqual([focus.x, 0, focus.z])
    const rotated = orbitPan(focus, eye, look, 48, 768)
    expect(rotated(80, 0).z).toBeLessThan(focus.z)
    expect(rotated(0, 80).x).toBeGreaterThan(focus.x)
    expect(pan(120, 120)).toEqual(focus)
  })
  it('平移不越过库边，拉到最远并旋转时相机仍在房间内', () => {
    const eye = new Vector3(),
      look = new Vector3()
    const center = { x: 0, z: 0 }
    orbitPose(center, 0, 7, 0.62, eye, look)
    const pan = orbitPan(center, eye, look, 82, 844)
    expect(pan(9000, -9000)).toEqual({ x: -X, z: Z })
    for (const x of [X, -X])
      for (const z of [Z, -Z]) {
        for (let i = 0; i < 64; i++) {
          orbitPose({ x, z }, (Math.PI * i) / 32, 55, 3.52, eye, look)
          expect(Math.abs(eye.x)).toBeLessThanOrEqual(3.450001)
          expect(Math.abs(eye.z)).toBeLessThanOrEqual(3.190001)
          expect(eye.y).toBeLessThanOrEqual(2.12)
          expect(look.toArray()).toEqual([x, 0, z])
        }
      }
  })
  it('观察时滚轮和捏合都能靠近到 62 cm，瞄准缩放和观察初始距离保持不变', () => {
    expect(limitZoom(0, false)).toBe(0.55)
    expect(orbitDistance(0, 1, 1)).toBe(2.74)
    expect(orbitDistance(MIN_ORBIT_MOVE, 1, 1)).toBeCloseTo(0.62)
    for (const narrow of [1, 2.78]) {
      const near = orbitDistance(0, limitZoom(0, true), narrow)
      expect(near).toBeCloseTo(0.62)
      expect(orbitDistance(0, 0.4, narrow)).toBeGreaterThan(near)
      expect(orbitDistance(0, 1.55, narrow)).toBe(3.52)
    }
  })
  it('保留九尺桌和球径，默认瞄准时母球视直径再增大约三成', () => {
    expect([X * 2000, Z * 2000, D * 1000]).toEqual([1270, 2540, 57.15])
    const lens = aimLens
    const size = (r: number, fov: number) => D / (2 * r * Math.tan((fov * Math.PI) / 360))
    expect(size(lens.distance, lens.fov) / size(1.38, 28)).toBeCloseTo(1.33, 1)
  })
  it('俯仰和整圈水平旋转不改变相机到母球的距离、投影坐标或球径', () => {
    const camera = new PerspectiveCamera(aimLens.fov, 16 / 9)
    const eye = new Vector3(),
      look = new Vector3()
    const b = new Vector3(X - R, R, Z - R)
    for (const zoom of [0.55, 1, 1.55]) {
      const radius = Math.min(aimLens.distance * zoom, 3.19 - b.z)
      let base: Vector3 | undefined
      for (const pitch of [MIN_PITCH, 22, 28, 36, MAX_PITCH]) {
        for (let i = 0; i <= 64; i++) {
          aimPose(b, (i * Math.PI) / 32, pitch, zoom, 1, eye, look)
          camera.position.copy(eye)
          camera.lookAt(look)
          camera.updateMatrixWorld()
          const screen = b.clone().project(camera)
          base ??= screen
          expect(eye.distanceTo(b)).toBeCloseTo(radius, 8)
          expect(screen.distanceTo(base)).toBeLessThan(1e-8)
        }
      }
    }
  })
  it('接触瞬间连同原来的视角和焦距一起保持，之后单向平滑过渡', () => {
    for (const fps of [30, 60, 120]) {
      const camera = new PerspectiveCamera(31, 16 / 9),
        rig = new CameraRig()
      const from = new Vector3(0.25, 0.7, 1.95),
        to = new Vector3(0, 1.35, 2.74)
      const up = new Vector3(0, 1, 0),
        look = new Vector3()
      rig.update(camera, from, new Vector3(0.25, 0.25, 0.99), up, 31, 'aim', 1 / fps)
      const original = camera.quaternion.clone()
      let prev = 0,
        lastRotation = 0
      for (let frame = 0; frame <= fps; frame++) {
        rig.update(camera, to, look, up, 48, 'follow', 1 / fps)
        const dist = camera.position.distanceTo(from)
        const angle = camera.quaternion.angleTo(original)
        if (frame / fps <= 0.14) {
          expect(dist).toBe(0)
          expect(angle).toBeLessThan(1e-6)
          expect(camera.fov).toBe(31)
        }
        expect(dist).toBeGreaterThanOrEqual(prev - 1e-8)
        expect(angle).toBeGreaterThanOrEqual(lastRotation - 1e-6)
        prev = dist
        lastRotation = angle
      }
      expect(camera.position.distanceTo(to)).toBeLessThan(1e-8)
      expect(camera.fov).toBe(48)
      rig.update(camera, from, look, up, 31, 'aim', 1 / fps)
      expect(camera.position.distanceTo(to)).toBeLessThan(1e-8)
    }
  })
})
