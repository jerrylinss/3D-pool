import { reactive, ref, shallowReactive, onMounted, onUnmounted, watch } from 'vue'
import { DRAW_LENGTH, REST_GAP, intent, MouseStroke, type StrokeMode } from './stroke'
import { defineStore } from 'pinia'
import { Match } from './game'
import { controls, createView, DEFAULT_PITCH } from './scene/view'
import { clamp, type Mode } from './model'
import { STEP, type Sound } from './physics'

function sound() {
  let ctx: AudioContext | undefined,
    last = 0
  function unlock() {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
  }
  const hit = (kind: Parameters<Sound>[0], v: number, x: number, z: number, volume: number) => {
    if (!ctx || v < 0.18) return
    const t = ctx.currentTime
    if (t - last < 0.009 && kind === 'ball') return
    last = t
    const length = kind === 'pot' ? 0.23 : kind === 'rail' ? 0.065 : kind === 'roll' ? 0.12 : 0.046
    const freq =
      { ball: 1960, rail: 365, pot: 220, cue: 860, roll: 98 }[kind] * (0.92 + 0.14 * Math.random())
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate)
    const samples = buffer.getChannelData(0)
    let prev = 0
    for (let i = 0; i < samples.length; i++) {
      const f = i / ctx.sampleRate
      const pulse = kind === 'pot' ? f % 0.084 : f
      const a = 2 * Math.PI * freq * pulse
      prev = 0.72 * prev + 0.28 * (Math.random() - 0.5)
      samples[i] =
        (kind === 'roll'
          ? prev * 0.068
          : (Math.sin(a) * 0.35 + Math.sin(a * 2.64) * 0.16 + prev * 2) *
            Math.exp((-pulse * 6) / length)) * Math.exp(-f / length)
    }
    const source = ctx.createBufferSource(),
      gain = ctx.createGain(),
      pan = ctx.createStereoPanner()
    gain.gain.value = (volume * clamp(v / 6, 0.08, 0.7)) / (1 + Math.abs(z) * 0.27)
    pan.pan.value = clamp(x, -0.8, 0.8)
    source.buffer = buffer
    source.connect(gain).connect(pan).connect(ctx.destination)
    source.start(t)
  }
  return { unlock, hit, close: () => ctx?.close() }
}

export const usePlay = defineStore('play', () => {
  const game = shallowReactive(new Match()),
    c = reactive(controls())
  const panel = ref(''),
    audio = ref(true),
    volume = ref(0.7),
    sense = ref(1),
    full = ref(false),
    error = ref('')
  const strokeMode = ref<StrokeMode>('release')
  const storageKey = 'real-pool.stroke-mode'
  try {
    if (localStorage.getItem(storageKey) === 'swing') strokeMode.value = 'swing'
  } catch {
    /* The offline file can run without storage access. */
  }
  watch(strokeMode, (mode) => {
    try {
      localStorage.setItem(storageKey, mode)
    } catch {
      /* keep this session's setting */
    }
  })
  return { game, c, panel, audio, volume, sense, full, error, strokeMode }
})

export function useControls() {
  const store = usePlay(),
    { game, c } = store
  const canvas = ref<HTMLCanvasElement>()
  const fx = sound(),
    keys = new Set<string>()
  let view: ReturnType<typeof createView> | undefined,
    raf = 0,
    shotDelay = 0,
    charge = 0
  let x = 0,
    y = 0,
    startX = 0,
    startY = 0,
    pointer = -1,
    drag: '' | 'pending' | 'rotate' | 'power' | 'orbit' | 'spin' | 'right' | 'pitch' = '',
    storedPower = c.power,
    stroke = new MouseStroke(),
    shotPower = 0,
    dirty = true,
    settle = 1
  const abort = new AbortController()
  const hit: Sound = (kind, v, x, z) => {
    if (store.audio) fx.hit(kind, v, x, z, store.volume)
  }
  const ready = () =>
    !store.panel && !game.moving && !game.hand && !game.choice && game.winner < 0 && !shotDelay
  function reset(mode: Mode = game.mode, practice = game.practice, next = false) {
    cancel()
    game.reset(mode, practice, next)
    Object.assign(c, controls(), { guide: c.guide, quality: c.quality })
    shotDelay = 0
    acc = 0
    store.panel = ''
  }
  function stopPointer() {
    const id = pointer
    pointer = -1
    drag = ''
    if (id >= 0 && canvas.value?.hasPointerCapture(id)) canvas.value.releasePointerCapture(id)
  }
  function cancel() {
    keys.clear()
    charge = 0
    stopPointer()
    if (c.dragging) {
      c.swing = 'idle'
      c.power = storedPower
      c.back = 0
      c.dragging = false
    }
  }
  function changeView(type: 'aim' | 'top' | 'orbit') {
    if (shotDelay) return
    cancel()
    if (type === 'orbit') {
      c.orbit = c.angle
      c.moveZ = c.moveX = 0
    }
    c.view = type
    c.height = 1
    c.zoom = 1
  }
  function strikeNow(power: number) {
    c.back = 0
    c.dragging = false
    c.orbit = c.angle
    c.moveZ = 0
    game.start(c.angle, power / 100, c.spin, (c.lift * Math.PI) / 180)
    hit('cue', power / 11, game.balls[0].x, game.balls[0].z)
  }
  function shoot() {
    if (!ready()) return
    if (c.view === 'orbit') {
      changeView('aim')
      return
    }
    if (store.audio) fx.unlock()
    charge = 0
    c.dragging = false
    shotPower = c.power
    shotDelay = 0.19
  }
  function spin(e: PointerEvent) {
    if (!ready() || c.dragging || pointer !== -1) return
    const el = e.currentTarget as HTMLElement
    if (e.type === 'pointerdown') el.setPointerCapture(e.pointerId)
    if (!el.hasPointerCapture(e.pointerId)) return
    const r = el.getBoundingClientRect()
    const x = (e.clientX - r.left - r.width / 2) / (0.36 * r.width),
      z = (r.top + r.height / 2 - e.clientY) / (0.36 * r.height)
    const l = Math.hypot(x, z),
      k = l < 0.1 ? 0 : 1 / Math.max(l, 1)
    c.spin = { x: x * k, z: z * k }
  }
  function down(e: PointerEvent) {
    if (pointer !== -1 || charge || !e.isPrimary || ![0, 2].includes(e.button)) return
    if (store.panel) {
      store.panel = ''
      return
    }
    if (game.hand && !game.choice && e.button === 0) {
      const p = view?.pick(e.clientX, e.clientY)
      if (p && game.place(p)) {
        autoAim()
        changeView('aim')
      } else game.message = '请在可用区域内摆放，避开其他球'
      return
    }
    if (!ready() && !(game.moving && e.button === 0)) return
    startX = x = e.clientX
    startY = y = e.clientY
    pointer = e.pointerId
    drag =
      e.button === 2
        ? 'right'
        : game.moving || c.view === 'orbit'
          ? 'orbit'
          : e.ctrlKey
            ? 'spin'
            : 'pending'
    storedPower = c.power
    stroke = new MouseStroke()
    canvas.value!.setPointerCapture(pointer)
    if (drag === 'pending' && store.strokeMode === 'swing' && store.audio) fx.unlock()
  }
  function move(e: PointerEvent) {
    if (pointer !== e.pointerId || (!ready() && !(game.moving && drag === 'orbit'))) return
    let dx = e.clientX - x,
      dy = e.clientY - y
    x = e.clientX
    y = e.clientY
    if (drag === 'right') {
      if (c.view !== 'aim' || Math.abs(y - startY) < 4) return
      drag = 'pitch'
      dy = y - startY
    }
    if (drag === 'pitch') {
      c.pitch = clamp(c.pitch - dy * 0.17 * store.sense, 7, 74)
    } else if (drag === 'orbit') {
      c.orbit += dx * 0.006
      c.height = clamp(c.height + dy * 0.004, 0.36, 1.55)
    } else if (drag === 'spin') {
      const sx = c.spin.x + dx * 0.015,
        sz = c.spin.z - dy * 0.015,
        k = Math.max(1, Math.hypot(sx, sz))
      c.spin = { x: sx / k, z: sz / k }
    } else {
      const distance = y - startY
      if (drag === 'pending') {
        dx = x - startX
        drag = intent(dx, distance, e.shiftKey)
        if (drag === 'pending') return
      }
      if (drag === 'power') {
        c.dragging = true
        if (store.strokeMode === 'swing') {
          const sample = stroke.update(distance, e.timeStamp)
          c.swing = sample.contact ? 'hit' : stroke.armed ? 'armed' : 'draw'
          c.back = sample.back
          c.power = sample.power
          if (sample.contact) {
            stopPointer()
            strikeNow(sample.power)
          }
        } else {
          c.power = clamp(Math.round((distance - 8) * 0.61), 0, 100)
          c.back = (DRAW_LENGTH * c.power) / 100
        }
      } else if (c.view === 'top') {
        const pos = view?.pick(x, y),
          b = game.balls[0]
        if (pos) c.angle = Math.atan2(pos.x - b.x, b.z - pos.z)
      } else c.angle += dx * (e.shiftKey ? 0.00018 : 0.003) * store.sense
    }
  }
  function up(e: PointerEvent) {
    if (pointer !== e.pointerId) return
    // A fast stroke may end with a final position reported only on pointerup.
    if (drag === 'power' && e.clientY !== y) move(e)
    if (pointer !== e.pointerId) return
    if (drag === 'right') changeView(c.view === 'orbit' ? 'aim' : 'orbit')
    else if (drag === 'power') {
      if (store.strokeMode === 'release' && c.power > 1) shoot()
      else cancel()
    }
    stopPointer()
  }
  function autoAim() {
    const white = game.balls[0],
      legal = game.legal()
    const target = game.balls
      .filter((b) => !b.down && legal.includes(b.id))
      .sort(
        (a, b) =>
          Math.hypot(a.x - white.x, a.z - white.z) - Math.hypot(b.x - white.x, b.z - white.z),
      )[0]
    if (target) c.angle = Math.atan2(target.x - white.x, white.z - target.z)
  }
  function key(e: KeyboardEvent) {
    if (store.panel && e.target instanceof HTMLInputElement && e.key !== 'Escape') return
    if (e.code === 'Space') e.preventDefault()
    if (e.type === 'keyup') {
      keys.delete(e.code)
      if (e.code === 'Space' && charge) shoot()
      return
    }
    if (e.repeat) return
    if (e.code === 'Escape') {
      cancel()
      store.panel = store.panel ? '' : 'settings'
      return
    }
    if (!ready() || pointer !== -1 || charge) return
    keys.add(e.code)
    if (e.code === 'Space') {
      if (c.view !== 'aim') {
        changeView('aim')
        return
      }
      storedPower = c.power
      charge = 0.001
      c.dragging = true
    }
    if (e.code === 'KeyV') changeView(c.view === 'top' ? 'aim' : 'top')
    if (e.code === 'KeyR') {
      c.spin = { x: 0, z: 0 }
      c.lift = 4
      c.pitch = DEFAULT_PITCH
      autoAim()
      changeView('aim')
    }
    if (e.code === 'KeyC') changeView(c.view === 'orbit' ? 'aim' : 'orbit')
  }
  function keyboard(dt: number) {
    const diff = (a: string, b: string) => Number(keys.has(a)) - Number(keys.has(b))
    if (keys.size && ready() && pointer === -1 && !charge) {
      if (c.view === 'orbit') {
        c.orbit += dt * diff('KeyD', 'KeyA') * 1.34
        c.moveZ = clamp(c.moveZ + dt * diff('KeyS', 'KeyW') * 1.4, -1.6, 0.78)
      } else {
        c.angle +=
          dt *
          (diff('KeyD', 'KeyA') + diff('ArrowRight', 'ArrowLeft')) *
          (keys.has('ShiftLeft') ? 0.041 : 0.94)
        if (c.view === 'aim') c.pitch = clamp(c.pitch + dt * diff('KeyW', 'KeyS') * 35, 7, 74)
        c.lift = clamp(c.lift + 24 * dt * diff('KeyE', 'KeyQ'), 3, 18)
      }
    }
    if (charge && ready()) {
      charge += dt
      c.power = clamp(Math.round(charge * 69), 1, 100)
      c.back = (DRAW_LENGTH * c.power) / 100
    }
  }
  let old = 0,
    acc = 0,
    lastRoll = 0
  function frame(now: number) {
    const dt = clamp((now - old) * 0.001, 0, 0.16)
    old = now
    if (!store.panel) {
      keyboard(dt)
      if (shotDelay) {
        shotDelay = Math.max(0, shotDelay - dt)
        c.back = (((DRAW_LENGTH * shotPower) / 100 + REST_GAP) * shotDelay) / 0.19 - REST_GAP
        if (!shotDelay) strikeNow(shotPower)
      }
      if (game.moving) {
        acc += dt
        while (acc >= STEP && game.moving) {
          game.advance(hit)
          view!.rotate()
          acc -= STEP
        }
        if (now - lastRoll > 125) {
          const b = game.balls.find((b) => !b.down && Math.hypot(b.vx, b.vz) > 0.38)
          if (b) hit('roll', Math.hypot(b.vx, b.vz), b.x, b.z)
          lastRoll = now
        }
        if (!game.moving) {
          acc = 0
          stopPointer()
          c.spin = { x: 0, z: 0 }
          c.swing = 'idle'
          c.power = 35
          autoAim()
        }
        dirty = true
      }
    }
    if (dirty) {
      settle = 1
      dirty = false
    }
    if (settle > 0) {
      view!.frame(dt)
      settle -= dt
    }
    raf = requestAnimationFrame(frame)
  }
  store.$subscribe(
    () => {
      dirty = true
    },
    { flush: 'sync' },
  )
  onMounted(() => {
    try {
      view = createView(canvas.value!, game, c)
    } catch (e) {
      store.error = '无法启动 3D 画面，请启用浏览器硬件加速并检查 WebGL 2 支持。'
      console.error(e)
      return
    }
    const opt = { signal: abort.signal }
    const el = canvas.value!
    el.addEventListener('pointerdown', down, opt)
    el.addEventListener('pointermove', move, opt)
    el.addEventListener('pointerup', up, opt)
    const lost = (e: PointerEvent) => {
      if (pointer === e.pointerId) cancel()
    }
    el.addEventListener('pointercancel', lost, opt)
    el.addEventListener('lostpointercapture', lost, opt)
    el.addEventListener(
      'wheel',
      (e) => {
        if (!store.panel && !c.dragging && !shotDelay && pointer === -1)
          c.zoom = clamp(c.zoom + Math.sign(e.deltaY) * 0.065, 0.55, 1.55)
      },
      opt,
    )
    window.addEventListener('keydown', key, opt)
    window.addEventListener('keyup', key, opt)
    window.addEventListener('blur', cancel, opt)
    window.addEventListener('resize', () => (dirty = true), opt)
    document.addEventListener(
      'fullscreenchange',
      () => (store.full = !!document.fullscreenElement),
      opt,
    )
    raf = requestAnimationFrame(frame)
  })
  onUnmounted(() => {
    abort.abort()
    cancelAnimationFrame(raf)
    view?.destroy()
    void fx.close()
  })
  return { store, game, c, canvas, reset, shoot, spin, changeView, cancel }
}
