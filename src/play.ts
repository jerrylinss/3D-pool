import { resolveCue } from './cue'
import { computed, reactive, ref, shallowReactive, onUnmounted, watch } from 'vue'
import {
  DRAW_LENGTH,
  REST_GAP,
  dragScale,
  aimDrag,
  PanFilter,
  MouseStroke,
  type StrokeMode,
} from './stroke'
import { defineStore } from 'pinia'
import { Match, defaultChase, type Setup } from './game'
import { planShot, prepareTurn } from './bot'
import { controls, createView } from './scene/view'
import { DEFAULT_PITCH, MIN_PITCH, MAX_PITCH } from './scene/camera'
import { clamp, type GameMode } from './model'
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
  const home = ref(true),
    started = ref(false)
  const setup = reactive<Setup>({
    mode: 8,
    opponent: 'local',
    difficulty: 'normal',
    chase: { ...defaultChase },
    wide: true,
  })
  const strokeMode = ref<StrokeMode>('swing')
  const touch = ref(window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0)
  const precise = ref(false)
  const storageKey = 'real-pool.stroke-mode'
  try {
    if (localStorage.getItem('real-pool.pockets') === '85') setup.wide = false
    if (localStorage.getItem(storageKey) === 'release') strokeMode.value = 'release'
  } catch {
    /* The offline file can run without storage access. */
  }
  watch(
    () => setup.wide,
    (wide) => {
      if (game.opening && !game.moving && !c.delivering) game.wide = wide
      try {
        localStorage.setItem('real-pool.pockets', wide ? '90' : '85')
      } catch {
        /* session only */
      }
    },
  )
  watch(strokeMode, (mode) => {
    try {
      localStorage.setItem(storageKey, mode)
    } catch {
      /* keep this session's setting */
    }
  })
  return {
    game,
    c,
    setup,
    home,
    started,
    panel,
    audio,
    volume,
    sense,
    full,
    error,
    strokeMode,
    touch,
    precise,
  }
})

export function useControls() {
  const store = usePlay(),
    { game, c } = store
  const canvas = ref<HTMLCanvasElement>()
  // Keep the requested settings intact, so turning away from a rail restores
  // the original stroke. Rendering, aim guide and actual shot share this pose.
  const pose = computed(() =>
    game.moving || game.hand || game.winner >= 0
      ? null
      : resolveCue(game.table, game.balls[0], c.angle, c.spin, c.lift, game.balls),
  )
  const fx = sound(),
    keys = new Set<string>()
  let view: ReturnType<typeof createView> | undefined,
    raf = 0,
    releaseDraw = 0,
    shotDelay = 0
  let x = 0,
    y = 0,
    startY = 0,
    startX = 0,
    pullAxis: { x: number; y: number } | null = null,
    pointer = -1,
    drag: '' | 'aim' | 'power' | 'orbit' | 'spin' | 'right' | 'pitch' = '',
    stroke = new MouseStroke(),
    dirty = true,
    settle = 1
  const pan = new PanFilter()
  const fingers = new Map<number, { x: number; y: number }>()
  let pinchDistance = 0,
    pinchZoom = 1,
    scale = 1
  let pullStart = 0,
    lastDistance = 0
  function spread() {
    const [a, b] = [...fingers.values()]
    return Math.max(8, Math.hypot(a.x - b.x, a.y - b.y))
  }
  const abort = new AbortController()
  const hit: Sound = (kind, v, x, z) => {
    if (store.audio) fx.hit(kind, v, x, z, store.volume)
  }
  let botTime = 0
  const ready = () =>
    !store.home &&
    !game.computerTurn &&
    !store.panel &&
    !game.moving &&
    !game.hand &&
    !game.choice &&
    game.winner < 0 &&
    !shotDelay
  function lobby() {
    cancel()
    store.panel = ''
    store.home = true
  }
  function begin(options: Setup) {
    Object.assign(store.setup, options)
    game.bot = options.opponent === 'bot' ? options.difficulty : null
    game.chase = { ...options.chase }
    reset(options.mode, options.opponent === 'practice')
    store.started = true
    store.home = false
    if (store.audio) fx.unlock()
  }
  function reset(mode: GameMode = game.mode, practice = game.practice, next = false) {
    cancel()
    store.precise = false
    botTime = 0
    game.wide = store.setup.wide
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
  function clearDraw() {
    c.swing = 'idle'
    c.power = 0
    c.back = 0
    c.dragging = false
    stroke = new MouseStroke()
  }
  function cancel() {
    keys.clear()
    fingers.clear()
    pinchDistance = 0
    stopPointer()
    c.locked = false
    if (!game.moving && !shotDelay && !game.computerTurn) clearDraw()
  }
  function lockAim() {
    if (!ready() || c.view === 'orbit' || c.locked) return
    if (pointer !== -1 && drag !== 'aim') return
    keys.clear()
    clearDraw()
    c.locked = true
    if (drag === 'aim') {
      // The pointer may already be held down. Discard the aiming travel.
      drag = 'power'
      startY = y
      startX = x
      pullAxis = null
    }
    if (store.audio) fx.unlock()
  }
  function toggleStroke() {
    if (c.locked) cancel()
    else lockAim()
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
    c.locked = false
    c.delivering = false
    c.swing = 'hit'
    c.orbit = c.angle
    c.moveZ = 0
    const actual = pose.value
    if (!actual) return
    game.start(c.angle, power / 100, actual.spin, (actual.lift * Math.PI) / 180)
    hit('cue', power / 11, game.balls[0].x, game.balls[0].z)
  }
  function spin(e: PointerEvent) {
    if (!ready() || c.locked || pointer !== -1) return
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
    if (store.home || (game.computerTurn && !game.moving)) return
    if (e.pointerType === 'touch') {
      store.touch = true
      if (!store.panel && !game.hand && !game.choice && game.winner < 0 && !shotDelay) {
        fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
        if (fingers.size > 1) {
          // Pinching always aborts a pending stroke. The remaining finger
          // must be lifted before starting a new gesture.
          if (c.locked) {
            clearDraw()
            c.locked = false
          }
          drag = ''
          pointer = -1
          canvas.value!.setPointerCapture(e.pointerId)
          pinchDistance = spread()
          pinchZoom = c.zoom
          return
        }
      }
    }
    if (pointer !== -1 || !e.isPrimary || ![0, 2].includes(e.button)) return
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
    if (c.locked && e.button !== 0) return
    pan.reset()
    scale = dragScale(canvas.value!.clientHeight, e.pointerType === 'touch')
    pullStart = e.timeStamp
    lastDistance = 0
    startX = x = e.clientX
    startY = y = e.clientY
    pullAxis = null
    pointer = e.pointerId
    if (e.button === 2) drag = 'right'
    else if (game.moving || c.view === 'orbit') drag = 'orbit'
    else if (c.locked) drag = 'power'
    else drag = e.ctrlKey ? 'spin' : 'aim'
    canvas.value!.setPointerCapture(pointer)
  }
  function move(e: PointerEvent) {
    if (fingers.has(e.pointerId) && pinchDistance) {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (fingers.size === 2 && !store.panel && !game.hand && c.view !== 'top')
        c.zoom = clamp((pinchZoom * pinchDistance) / spread(), 0.55, 1.55)
      return
    }
    if (pointer !== e.pointerId || (!ready() && !(game.moving && drag === 'orbit'))) return
    const dx = e.clientX - x
    let dy = e.clientY - y
    x = e.clientX
    y = e.clientY
    if (drag === 'right') {
      if (c.view !== 'aim' || Math.abs(y - startY) < 4) return
      drag = 'pitch'
      dy = y - startY
    }
    if (drag === 'pitch') {
      c.pitch = clamp(c.pitch - dy * 0.105 * store.sense, MIN_PITCH, MAX_PITCH)
    } else if (drag === 'orbit') {
      c.orbit += dx * 0.006
      c.height = clamp(c.height + pan.filter(dx, dy) * 0.003, 0.48, 1.4)
    } else if (drag === 'spin') {
      const sx = c.spin.x + dx * 0.015,
        sz = c.spin.z - dy * 0.015,
        k = Math.max(1, Math.hypot(sx, sz))
      c.spin = { x: sx / k, z: sz / k }
    } else {
      if (drag === 'power' && c.locked) {
        const horizontal = x - startX,
          vertical = y - startY
        if (!pullAxis) {
          if (Math.hypot(horizontal, vertical) < 4) return
          // In the overhead view a phone user can drag along the visible
          // shaft, even when the cue points sideways. Keep down-pull too.
          const along = view!.strokeAxis()
          const projection = horizontal * along.x + vertical * along.y
          pullAxis = c.view === 'top' && projection > Math.max(vertical, 0) ? along : { x: 0, y: 1 }
        }
        const distance = (horizontal * pullAxis.x + vertical * pullAxis.y) * scale
        if (!c.dragging && distance < 3) return
        c.dragging = true
        if (store.strokeMode === 'swing') {
          const sample = stroke.update(distance, e.timeStamp, e.pointerType === 'touch')
          c.swing = sample.contact ? 'hit' : stroke.armed ? 'armed' : 'draw'
          c.back = sample.back
          c.power = sample.power
          if (sample.contact) {
            stopPointer()
            strikeNow(sample.power)
          }
        } else {
          if (distance !== lastDistance) {
            if (distance < lastDistance) pullStart = e.timeStamp
            const speed = distance / Math.max(8, e.timeStamp - pullStart)
            const reach = clamp((distance - 8) / 166, 0, 1)
            c.power = clamp(
              Math.round(
                100 *
                  reach ** (e.pointerType === 'touch' ? 1.15 : 1) *
                  (0.65 + 0.35 * clamp(speed / 1.1, 0, 1)),
              ),
              0,
              100,
            )
            c.back = DRAW_LENGTH * reach
            lastDistance = distance
          }
        }
      } else if (c.view === 'top') {
        const pos = view?.pick(x, y),
          b = game.balls[0]
        if (pos) c.angle = Math.atan2(pos.x - b.x, b.z - pos.z)
      } else if (drag === 'aim') {
        Object.assign(
          c,
          aimDrag(
            c.angle,
            c.pitch,
            dx,
            pan.filter(dx, dy),
            store.sense * (e.pointerType === 'touch' ? 1.45 : 1),
            e.shiftKey || store.precise,
          ),
        )
      }
    }
  }
  function up(e: PointerEvent) {
    fingers.delete(e.pointerId)
    if (!fingers.size) pinchDistance = 0
    if (pointer !== e.pointerId) return
    // Fast pans and strokes can report the final delta only on pointerup.
    if (e.clientX !== x || e.clientY !== y) move(e)
    if (pointer !== e.pointerId) return
    if (drag === 'right') changeView(c.view === 'orbit' ? 'aim' : 'orbit')
    else if (drag === 'power') {
      if (c.locked && store.strokeMode === 'release' && c.power > 1) {
        c.delivering = true
        c.locked = false
        c.dragging = false
        releaseDraw = c.back
        shotDelay = 0.19
      } else clearDraw()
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
  function recenter() {
    if (!ready() || c.locked) return
    c.spin = { x: 0, z: 0 }
    c.lift = 4
    c.pitch = DEFAULT_PITCH
    autoAim()
    changeView('aim')
  }
  function key(e: KeyboardEvent) {
    if (store.home) return
    if (e.type === 'keyup') {
      keys.delete(e.code)
      if (e.code === 'Space' && c.locked) cancel()
      return
    }
    if (e.code === 'Escape' && !e.repeat) {
      const wasLocked = c.locked
      cancel()
      if (!wasLocked) store.panel = store.panel ? '' : 'settings'
      return
    }
    if (store.panel) return
    if (e.code === 'Space') {
      e.preventDefault()
      if (!e.repeat) lockAim()
      return
    }
    if (e.repeat || !ready() || pointer !== -1 || c.locked) return
    keys.add(e.code)
    if (e.code === 'KeyV') changeView(c.view === 'top' ? 'aim' : 'top')
    if (e.code === 'KeyR') recenter()
    if (e.code === 'KeyC') changeView(c.view === 'orbit' ? 'aim' : 'orbit')
  }
  function keyboard(dt: number) {
    const diff = (a: string, b: string) => Number(keys.has(a)) - Number(keys.has(b))
    if (keys.size && ready() && pointer === -1 && !c.locked) {
      if (c.view === 'orbit') {
        c.orbit += dt * diff('KeyD', 'KeyA') * 1.34
        c.moveZ = clamp(c.moveZ + dt * diff('KeyS', 'KeyW') * 1.4, -1.6, 0.78)
      } else {
        c.angle +=
          dt *
          (diff('KeyD', 'KeyA') + diff('ArrowRight', 'ArrowLeft')) *
          (keys.has('ShiftLeft') ? 0.041 : 0.94)
        if (c.view === 'aim')
          c.pitch = clamp(c.pitch + dt * diff('KeyW', 'KeyS') * 28, MIN_PITCH, MAX_PITCH)
        c.lift = clamp(c.lift + 24 * dt * diff('KeyE', 'KeyQ'), 3, 18)
      }
    }
  }
  let old = 0,
    acc = 0,
    lastRoll = 0
  function computer(dt: number) {
    if (!botTime) {
      prepareTurn(game)
      const shot = planShot(game)
      c.angle = shot.angle
      c.spin = { x: 0, z: 0 }
      c.lift = 4
      c.power = shot.power
      c.view = 'top'
    }
    botTime += dt
    // Use the same frame clock as play so pause, returning home and resets
    // cannot leave an outstanding strike in a different match.
    const draw = clamp((botTime - 0.65) / 0.52, 0, 1)
    c.back = DRAW_LENGTH * (c.power / 100) * draw * (1 - clamp((botTime - 1.28) / 0.18, 0, 1))
    if (botTime >= 1.46) {
      botTime = 0
      strikeNow(c.power)
    }
  }
  function frame(now: number) {
    const dt = clamp((now - old) * 0.001, 0, 0.16)
    old = now
    if (store.home) return
    if (!store.panel) {
      if (game.computerTurn && !game.moving) computer(dt)
      keyboard(dt)
      if (shotDelay) {
        shotDelay = Math.max(0, shotDelay - dt)
        c.back = ((releaseDraw + REST_GAP) * shotDelay) / 0.19 - REST_GAP
        if (!shotDelay) strikeNow(c.power)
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
          clearDraw()
          if (game.bot && !game.computerTurn) c.view = 'aim'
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
      view!.frame(dt, pose.value)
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
  watch(
    () => store.home,
    (home) => {
      if (home || store.error) return
      dirty = true
      old = performance.now()
      cancelAnimationFrame(raf)
      if (view) {
        raf = requestAnimationFrame(frame)
        return
      }
      try {
        view = createView(canvas.value!, game, c)
      } catch (e) {
        store.error = '无法启动 3D 画面，请启用浏览器硬件加速并检查 WebGL 2 支持。'
        console.error(e)
        return
      }
      const opt = { signal: abort.signal }
      const el = canvas.value!
      // Pointer events own the canvas gestures. Prevent a fast stroke from
      // being interpreted as a fling that consumes the next tap on the HUD.
      el.addEventListener('touchstart', (e) => e.preventDefault(), { ...opt, passive: false })
      el.addEventListener('pointerdown', down, opt)
      el.addEventListener('pointermove', move, opt)
      el.addEventListener('pointerup', up, opt)
      const lost = (e: PointerEvent) => {
        fingers.delete(e.pointerId)
        if (!fingers.size) pinchDistance = 0
        if (pointer === e.pointerId) cancel()
      }
      el.addEventListener('pointercancel', lost, opt)
      el.addEventListener('lostpointercapture', lost, opt)
      el.addEventListener(
        'wheel',
        (e) => {
          if (!store.panel && !c.locked && !shotDelay && pointer === -1)
            c.zoom = clamp(c.zoom + Math.sign(e.deltaY) * 0.065, 0.55, 1.55)
        },
        opt,
      )
      window.addEventListener('keydown', key, opt)
      window.addEventListener('keyup', key, opt)
      window.addEventListener('blur', cancel, opt)
      window.addEventListener(
        'resize',
        () => {
          if (fingers.size || c.dragging) cancel()
          dirty = true
        },
        opt,
      )
      document.addEventListener(
        'visibilitychange',
        () => {
          if (document.hidden) cancel()
        },
        opt,
      )
      document.addEventListener(
        'fullscreenchange',
        () => (store.full = !!document.fullscreenElement),
        opt,
      )
      raf = requestAnimationFrame(frame)
    },
    { flush: 'post' },
  )
  onUnmounted(() => {
    abort.abort()
    cancelAnimationFrame(raf)
    view?.destroy()
    void fx.close()
  })
  return {
    store,
    game,
    c,
    pose,
    canvas,
    lobby,
    begin,
    reset,
    toggleStroke,
    spin,
    changeView,
    recenter,
    cancel,
  }
}
