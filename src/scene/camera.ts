import * as T from 'three'
import { R, type Point } from '../model'

export const DEFAULT_PITCH = 20
export const DEFAULT_ORBIT_PITCH = 26
export const MIN_PITCH = 7
export const MAX_PITCH = 44
const HOLD = 0.14
const TRACK = 0.72
const RETURN = 0.48

// Aiming and spectator views use different look-at distances. Interpolating
// those targets can swing the lens faster than the camera moves. Blend the
// actual rendered pose (including its orientation and FOV) from contact.
export type CameraMode = 'aim' | 'orbit' | 'top' | 'follow'
export class CameraRig {
  private fromEye = new T.Vector3()
  private fromRotation = new T.Quaternion()
  private fromFov = 0
  private desired = new T.Quaternion()
  private basis = new T.Matrix4()
  private mode?: CameraMode
  private duration = 0
  private elapsed = Infinity

  update(
    camera: T.PerspectiveCamera,
    eye: T.Vector3,
    look: T.Vector3,
    up: T.Vector3,
    fov: number,
    mode: CameraMode,
    dt: number,
  ) {
    const follow = mode === 'follow'
    this.desired.setFromRotationMatrix(this.basis.lookAt(eye, look, up))
    if (this.mode && this.mode !== mode) {
      this.duration = follow ? TRACK : this.mode === 'follow' ? RETURN : 0.35
      this.fromEye.copy(camera.position)
      this.fromRotation.copy(camera.quaternion)
      this.fromFov = camera.fov
      this.elapsed = 0
    } else this.elapsed += dt
    const first = !this.mode
    this.mode = mode
    const hold = follow ? HOLD : 0,
      duration = this.duration
    if (this.elapsed !== Infinity) {
      const t = T.MathUtils.smootherstep(this.elapsed, hold, hold + duration)
      camera.position.lerpVectors(this.fromEye, eye, t)
      camera.quaternion.slerpQuaternions(this.fromRotation, this.desired, t)
      camera.fov = T.MathUtils.lerp(this.fromFov, fov, t)
      if (t === 1) this.elapsed = Infinity
    } else if (mode !== 'follow' || first) {
      // The rendered aim must match the input exactly. No residual easing
      // can leak from a drag into the next locked stroke.
      camera.position.copy(eye)
      camera.quaternion.copy(this.desired)
      camera.fov = fov
    } else {
      const k = 1 - Math.exp(-dt * 12)
      camera.position.lerp(eye, k)
      camera.quaternion.slerp(this.desired, k)
      camera.fov = T.MathUtils.lerp(camera.fov, fov, k)
    }
    camera.updateProjectionMatrix()
  }
}

// The radius, field of view and on-screen cue-ball anchor are independent
// of both rotations. The wheel is the only input that changes magnification.
export const aimLens = { distance: 1.26, fov: 23, offset: 5.5 }

export function aimPose(
  white: Point,
  angle: number,
  pitchDegrees: number,
  zoom: number,
  narrow: number,
  eye: T.Vector3,
  look: T.Vector3,
) {
  const pitch = T.MathUtils.degToRad(pitchDegrees)
  const radius = Math.min(
    aimLens.distance * zoom * Math.sqrt(narrow),
    3.45 - Math.abs(white.x),
    3.19 - Math.abs(white.z),
  )
  const d = radius * Math.cos(pitch)
  const fx = Math.sin(angle),
    fz = -Math.cos(angle)
  eye.set(white.x - d * fx, R + radius * Math.sin(pitch), white.z - d * fz)
  const tilt = pitch - T.MathUtils.degToRad(aimLens.offset)
  look.set(eye.x + Math.cos(tilt) * fx, eye.y - Math.sin(tilt), eye.z + Math.cos(tilt) * fz)
}
