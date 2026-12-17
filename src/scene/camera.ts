import * as T from 'three'

export const DEFAULT_PITCH = 28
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
    } else if (mode === 'aim' || first) {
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

export function aimLens(pitch: number) {
  const rise = Math.max(0, pitch - DEFAULT_PITCH)
  // Bring the balls closer at normal eye level. Back off gradually on
  // steep views so the far end stays clear of the score strip.
  return { distance: 1.49 + rise * 0.018, fov: 31 + rise * 0.42, offset: 6.45 + rise * 0.15 }
}
