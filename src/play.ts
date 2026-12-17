import { reactive, ref, shallowReactive, onMounted, onUnmounted } from 'vue'
import { defineStore } from 'pinia'
import { Match } from './game'
import { controls, createView } from './scene/view'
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
  return { game, c, panel, audio, volume, sense, full, error }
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
    drag = '',
    distance = 0,
    dirty = true,
    settle = 1
  const abort = new AbortController()
  const hit: Sound = (kind, v, x, z) => {
    if (store.audio) fx.hit(kind, v, x, z, store.volume)
  }
  const ready = () =>
    !store.panel && !game.moving && !game.hand && !game.choice && game.winner < 0 && !shotDelay
  function reset(mode: Mode = game.mode, practice = game.practice, next = false) {
    game.reset(mode, practice, next)
    Object.assign(c, controls(), { guide: c.guide, quality: c.quality })
    cancel()
    shotDelay = 0
    acc = 0
    store.panel = ''
  }
  function cancel() {
    keys.clear()
    charge = 0
    drag = ''
    c.dragging = false
  }
  function changeView(type: 'aim' | 'top' | 'orbit') {
    if (type === 'orbit') {
      c.orbit = c.angle
      c.moveZ = c.moveX = 0
    }
    c.view = type
    c.height = 1
    c.zoom = 1
  }
  function shoot() {
    if (!ready()) return
    if (c.view === 'orbit') {
      changeView('aim')
      return
    }
    if (store.audio) fx.unlock()
    c.dragging = false
    charge = 0
    shotDelay = 0.19
  }
  function spin(e: PointerEvent) {
    if (!ready()) return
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
    if (store.panel) {
      store.panel = ''
      return
    }
    if (game.moving && e.button === 0) {
      x = e.clientX
      y = e.clientY
      drag = 'orbit'
      canvas.value!.setPointerCapture(e.pointerId)
      return
    }
    if (game.hand && !game.choice) {
      const p = view?.pick(e.clientX, e.clientY)
      if (p && game.place(p)) {
        autoAim()
        changeView('aim')
      } else game.message = '请在可用区域内摆放，避开其他球'
      return
    }
    if (!ready()) return
    if (e.button === 2) {
      changeView(c.view === 'orbit' ? 'aim' : 'orbit')
      return
    }
    if (e.button !== 0) return
    x = e.clientX
    y = e.clientY
    distance = 0
    drag = c.view === 'orbit' ? 'orbit' : e.ctrlKey ? 'spin' : 'aim'
    canvas.value!.setPointerCapture(e.pointerId)
  }
  function move(e: PointerEvent) {
    if (!drag || (!ready() && !(game.moving && drag === 'orbit'))) return
    const dx = e.clientX - x,
      dy = e.clientY - y
    distance += dy
    x = e.clientX
    y = e.clientY
    if (drag === 'orbit') {
      c.orbit += dx * 0.006
      c.height = clamp(c.height + dy * 0.004, 0.36, 1.55)
    } else if (drag === 'spin') {
      const sx = c.spin.x + dx * 0.015,
        sz = c.spin.z - dy * 0.015,
        k = Math.max(1, Math.hypot(sx, sz))
      c.spin = { x: sx / k, z: sz / k }
    } else {
      if (drag === 'aim' && Math.abs(dx) > 2 && Math.abs(dx) > Math.abs(dy)) drag = 'rotate'
      if (drag === 'aim' && Math.abs(distance) > 10) drag = 'power'
      if (drag === 'power') {
        c.dragging = true
        c.power = clamp(Math.round((distance - 10) * 0.61), 0, 100)
      } else if (c.view === 'top' && drag === 'rotate') {
        const pos = view?.pick(x, y),
          b = game.balls[0]
        if (pos) c.angle = Math.atan2(pos.x - b.x, b.z - pos.z)
      } else c.angle += dx * (e.shiftKey ? 0.00018 : 0.003) * store.sense
    }
  }
  function up() {
    if (drag === 'power' && c.power > 1) shoot()
    drag = ''
    c.dragging = false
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
    if (!ready()) return
    keys.add(e.code)
    if (e.code === 'Space') {
      if (c.view !== 'aim') {
        changeView('aim')
        return
      }
      charge = 0.001
      c.dragging = true
    }
    if (e.code === 'KeyV') changeView(c.view === 'top' ? 'aim' : 'top')
    if (e.code === 'KeyR') {
      c.spin = { x: 0, z: 0 }
      c.lift = 4
      autoAim()
      changeView('aim')
    }
    if (e.code === 'KeyC') changeView(c.view === 'orbit' ? 'aim' : 'orbit')
  }
  function keyboard(dt: number) {
    const diff = (a: string, b: string) => Number(keys.has(a)) - Number(keys.has(b))
    if (keys.size && ready()) {
      if (c.view === 'orbit') {
        c.orbit += dt * diff('KeyD', 'KeyA') * 1.34
        c.moveZ = clamp(c.moveZ + dt * diff('KeyS', 'KeyW') * 1.4, -1.6, 0.78)
      } else {
        c.angle +=
          dt *
          (diff('KeyD', 'KeyA') + diff('ArrowRight', 'ArrowLeft')) *
          (keys.has('ShiftLeft') ? 0.041 : 0.94)
        c.height = clamp(c.height + dt * diff('KeyW', 'KeyS'), 0.32, 1.72)
        c.lift = clamp(c.lift + 24 * dt * diff('KeyE', 'KeyQ'), 3, 18)
      }
    }
    if (charge && ready()) {
      charge += dt
      c.power = clamp(Math.round(charge * 69), 1, 100)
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
        c.back = ((shotDelay > 0 ? (0.2 * shotDelay) / 0.19 : 0) * c.power) / 100
        if (!shotDelay) {
          c.orbit = c.angle
          c.moveZ = 0
          game.start(c.angle, c.power / 100, c.spin, (c.lift * Math.PI) / 180)
          hit('cue', c.power / 11, game.balls[0].x, game.balls[0].z)
        }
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
          drag = ''
          c.spin = { x: 0, z: 0 }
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
    el.addEventListener('pointercancel', cancel, opt)
    el.addEventListener(
      'wheel',
      (e) => {
        if (!store.panel) c.zoom = clamp(c.zoom + Math.sign(e.deltaY) * 0.065, 0.55, 1.55)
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
