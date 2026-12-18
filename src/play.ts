import { sound } from './impacts'
import { DEFAULT_LIFT, MAX_MANUAL_LIFT, resolveCue } from './cue'
import { computed, reactive, ref, shallowReactive, onUnmounted, watch } from 'vue'
import {
  DRAW_LENGTH,
  REST_GAP,
  dragScale,
  strikePower,
  readTuning,
  reachRatio,
  strokePower,
  SpeedWindow,
  aimDrag,
  PanFilter,
  MouseStroke,
  type StrokeMode,
} from './stroke'
import { defineStore } from 'pinia'
import { Match, defaultChase, type Setup } from './game'
import { planShot, prepareTurn } from './bot'
import { controls, createView } from './scene/view'
import {
  DEFAULT_PITCH,
  DEFAULT_ORBIT_PITCH,
  MIN_PITCH,
  MAX_PITCH,
  MIN_ORBIT_MOVE,
  limitZoom,
} from './scene/camera'
import { clamp, type GameMode, type Point } from './model'
import { STEP, step, type Sound } from './physics'
import { useRoom } from './online'
import { restore, type State } from '../shared/room'
import { nudge } from './placement'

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
  })
  const strokeMode = ref<StrokeMode>('swing')
  const touch = ref(window.matchMedia('(pointer: coarse)').matches)
  const precise = ref(false)
  const tuning = reactive({ mouse: readTuning(false), touch: readTuning(true) })
  const oldVertical = ref(false)
  const tuningKey = 'cainiao-pool.controls'
  const storageKey = 'real-pool.stroke-mode'
  try {
    if (localStorage.getItem(storageKey) === 'release') strokeMode.value = 'release'
    const saved = JSON.parse(localStorage.getItem(tuningKey) || '{}')
    tuning.mouse = readTuning(false, saved?.mouse)
    tuning.touch = readTuning(true, saved?.touch)
    oldVertical.value = saved?.oldVertical === true
  } catch {
    /* The offline file can run without storage access. */
  }
  watch(
    [tuning, oldVertical],
    () => {
      try {
        localStorage.setItem(
          tuningKey,
          JSON.stringify({ ...tuning, oldVertical: oldVertical.value }),
        )
      } catch {
        /* session only */
      }
    },
    { deep: true },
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
    tuning,
    oldVertical,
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
    releaseTouch = false,
    shotDelay = 0
  let x = 0,
    y = 0,
    startY = 0,
    startX = 0,
    pullAxis: { x: number; y: number } | null = null,
    pointer = -1,
    drag: '' | 'aim' | 'power' | 'orbit' | 'spin' | 'right' | 'pitch' | 'place' | 'pan' = '',
    stroke = new MouseStroke(),
    dirty = true,
    settle = 1
  const pan = new PanFilter()
  const releaseSpeed = new SpeedWindow()
  const drawLength = ref(DRAW_LENGTH)
  const liveTuning = ref(false)
  const placementError = ref(false)
  const placing = ref(false)
  const previousShot = ref<{ power: number; speed: number } | null>(null)
  let savedView: ReturnType<typeof controls> | undefined
  const fingers = new Map<number, { x: number; y: number }>()
  let panFromStart: ((dx: number, dy: number) => Point) | undefined
  let pinchDistance = 0,
    pinchZoom = 1,
    scale = 1
  let pullStart = 0,
    lastDistance = 0
  function twoFingers() {
    const [a, b] = [...fingers.values()]
    return {
      distance: Math.max(8, Math.hypot(a.x - b.x, a.y - b.y)),
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
    }
  }
  const abort = new AbortController()
  const hit: Sound = (kind, v, x, z, pottedId) => {
    if (kind === 'pot' && pottedId) view?.stars.burst(x, z)
    if (store.audio) fx.hit(kind, v, x, z, store.volume)
  }
  let botTime = 0
  let localGuide = 0
  const room = useRoom(applyRoom, () => {
    cancel()
    shotDelay = 0
    c.delivering = false
    store.panel = ''
    store.home = true
    store.started = false
    c.guide = localGuide
  })
  const { net } = room
  function applyRoom(data: State, first: boolean) {
    const match = data.match!
    if (first) {
      localGuide = c.guide
      game.bot = null
      reset(data.rules.mode, false)
      store.started = false
      store.home = false
    }
    const newShot = !game.moving && match.moving
    const switching = first || match.turn !== game.turn || game.winner >= 0
    cancel()
    shotDelay = acc = 0
    c.delivering = false
    if (store.panel === 'spin') store.panel = ''
    restore(game, match)
    c.guide = data.guide
    if (switching) {
      c.spin = { x: 0, z: 0 }
      c.lift = DEFAULT_LIFT
      store.precise = false
    }
    if (data.stroke) {
      const { angle, power } = data.stroke
      c.back = 0
      c.dragging = false
      c.angle = c.orbit = angle
      c.power = power
      c.swing = 'hit'
      if (newShot) {
        store.precise = false
        c.spin = { x: 0, z: 0 }
        c.lift = DEFAULT_LIFT
        const white = game.balls[0]
        hit('cue', Math.hypot(white.vx, white.vz), white.x, white.z)
      }
    } else {
      clearDraw()
      c.view = game.turn === net.ticket?.seat ? 'aim' : 'top'
      c.zoom = 1
      if (!game.hand) autoAim()
    }
    dirty = true
  }
  watch(
    () => net.paused,
    (paused) => {
      if (!paused || !net.active) return
      cancel()
      shotDelay = 0
      c.delivering = false
      if (store.panel === 'spin') store.panel = ''
    },
  )
  const ready = () =>
    !store.home &&
    !net.waiting &&
    !game.computerTurn &&
    !store.panel &&
    !game.moving &&
    !game.hand &&
    !game.choice &&
    game.winner < 0 &&
    !shotDelay
  function lobby() {
    cancel()
    if (net.active) {
      store.panel = 'leave'
      return
    }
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
    liveTuning.value = false
    savedView = undefined
    previousShot.value = null
    store.precise = false
    botTime = 0
    game.reset(mode, practice, next)
    view?.stars.clear()
    Object.assign(c, controls(), { guide: c.guide, quality: c.quality })
    shotDelay = 0
    acc = 0
    store.panel = ''
  }
  function stopPointer() {
    const id = pointer
    placing.value = false
    panFromStart = undefined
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
  function clearPlacement() {
    c.placement = null
    placementError.value = false
  }
  function cancel() {
    clearPlacement()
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
  function editSpin() {
    if (!ready()) return
    // A second finger may open the dial during a pull. Discard the pull
    // before releasing capture, keeping the locked aim for the next stroke.
    stopPointer()
    fingers.clear()
    pinchDistance = 0
    clearDraw()
    keys.clear()
    store.panel = 'spin'
  }
  function cycleGuide() {
    if (!net.active && ready() && !c.locked) c.guide = (c.guide + 1) % 3
  }
  function changeView(type: 'aim' | 'top' | 'orbit') {
    if (shotDelay) return
    cancel()
    c.focus = { x: 0, z: 0 }
    if (type === 'orbit') {
      c.orbit = c.angle
      c.moveZ = 0
    }
    c.view = type
    c.orbitPitch = DEFAULT_ORBIT_PITCH
    c.zoom = 1
  }
  function trial(action: 'start' | 'retry' | 'leave') {
    if (!game.practice || store.panel || c.locked || c.delivering) return
    if (action === 'start') {
      if (!game.startTest()) return
      cancel()
      savedView = { ...c }
      previousShot.value = null
      Object.assign(c, controls(), {
        guide: c.guide,
        quality: c.quality,
        spin: c.spin,
        lift: c.lift,
      })
    } else if (!game.testing) return
    else if (action === 'leave') {
      game.leaveTest()
      cancel()
      Object.assign(c, savedView, { guide: c.guide, quality: c.quality })
      savedView = undefined
      previousShot.value = null
    } else {
      game.resetTest()
      cancel()
    }
    view?.stars.clear()
    if (game.testing) autoAim()
    acc = 0
  }
  function strikeNow(power: number, touch = false) {
    c.back = 0
    c.dragging = false
    c.locked = false
    c.delivering = false
    c.swing = 'hit'
    c.orbit = c.angle
    c.moveZ = 0
    const actual = pose.value
    if (!actual) return
    if (net.active) {
      if (!net.waiting)
        room.send({
          type: 'strike',
          angle: c.angle % (2 * Math.PI),
          power,
          spin: { ...c.spin },
          lift: c.lift,
        })
      clearDraw()
      return
    }
    game.start(c.angle, strikePower(power, touch), actual.spin, (actual.lift * Math.PI) / 180)
    store.precise = false
    // Repeat the requested stroke on the fixed drill, even on an early retry.
    if (!game.testing) {
      c.spin = { x: 0, z: 0 }
      c.lift = DEFAULT_LIFT
    }
    const white = game.balls[0]
    const speed = Math.hypot(white.vx, white.vz)
    if (game.practice) previousShot.value = { power, speed }
    hit('cue', speed, white.x, white.z)
  }
  function previewPlacement(e: PointerEvent) {
    const p = view?.pick(e.clientX, e.clientY)
    c.placement = p && game.valid(p) ? { x: p.x, z: p.z } : null
    placementError.value = !c.placement
  }
  function nudgePlacement(dx: number, dy: number) {
    const el = canvas.value
    if (!el || !c.placement || placing.value || store.panel || store.home) return
    c.placement = nudge(game, c.placement, dx, dy, el.clientWidth / el.clientHeight > 1.15)
  }
  function confirmPlacement() {
    if (
      placing.value ||
      !c.placement ||
      !game.hand ||
      net.waiting ||
      game.choice ||
      game.computerTurn ||
      store.panel ||
      store.home
    )
      return
    if (net.active) {
      room.send({ type: 'place', point: { ...c.placement } })
      return
    }
    if (!game.place(c.placement)) {
      c.placement = null
      placementError.value = true
      return
    }
    autoAim()
    changeView('aim')
  }
  function down(e: PointerEvent) {
    if (store.home || (net.waiting && !game.moving) || (game.computerTurn && !game.moving)) return
    if (e.pointerType === 'touch') {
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
          const pair = twoFingers()
          startX = pair.x
          startY = pair.y
          panFromStart = c.view === 'orbit' ? view!.startPan() : undefined
          pinchDistance = pair.distance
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
      pointer = e.pointerId
      drag = 'place'
      placing.value = true
      canvas.value!.setPointerCapture(pointer)
      previewPlacement(e)
      return
    }
    if (!ready() && !(game.moving && e.button === 0)) return
    if (c.locked && e.button !== 0) return
    pan.reset()
    scale = dragScale(canvas.value!.clientHeight, e.pointerType === 'touch')
    pullStart = e.timeStamp
    releaseSpeed.reset(0, pullStart)
    lastDistance = 0
    startX = x = e.clientX
    startY = y = e.clientY
    pullAxis = null
    pointer = e.pointerId
    if (c.view === 'orbit' && (e.button === 2 || e.shiftKey)) panFromStart = view!.startPan()
    if (e.button === 2) drag = 'right'
    else if (c.view === 'orbit' && e.shiftKey) drag = 'pan'
    else if (game.moving || c.view === 'orbit') drag = 'orbit'
    else if (e.ctrlKey) drag = 'spin'
    else drag = c.locked ? 'power' : 'aim'
    canvas.value!.setPointerCapture(pointer)
  }
  function move(e: PointerEvent) {
    if (pointer === e.pointerId && drag === 'place') return previewPlacement(e)
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pinchDistance && fingers.has(e.pointerId)) {
      if (fingers.size === 2 && !store.panel && !game.hand && c.view !== 'top') {
        const pair = twoFingers()
        c.zoom = limitZoom((pinchZoom * pinchDistance) / pair.distance, c.view === 'orbit')
        if (panFromStart) c.focus = panFromStart(pair.x - startX, pair.y - startY)
      }
      return
    }
    if (pointer !== e.pointerId || (!ready() && !(game.moving && drag === 'orbit'))) return
    const dx = e.clientX - x
    let dy = e.clientY - y
    x = e.clientX
    y = e.clientY
    if (drag === 'right' && c.view === 'orbit') {
      if (Math.hypot(x - startX, y - startY) < 5) return
      drag = 'pan'
    }
    if (drag === 'pan' && panFromStart) {
      c.focus = panFromStart(x - startX, y - startY)
      return
    }
    if (drag === 'right') {
      if (c.view !== 'aim' || Math.abs(y - startY) < 4) return
      drag = 'pitch'
      dy = y - startY
    }
    const verticalSign = store.oldVertical ? -1 : 1
    if (drag === 'pitch') {
      c.pitch = clamp(c.pitch + verticalSign * dy * 0.105 * store.sense, MIN_PITCH, MAX_PITCH)
    } else if (drag === 'orbit') {
      c.orbit += dx * 0.006
      c.orbitPitch = clamp(c.orbitPitch + verticalSign * pan.filter(dx, dy) * 0.105, MIN_PITCH, 55)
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
        const touch = e.pointerType === 'touch'
        const tuning = touch ? store.tuning.touch : store.tuning.mouse
        drawLength.value = tuning.draw / 100
        if (store.strokeMode === 'swing') {
          const sample = stroke.update(distance, e.timeStamp, touch, tuning)
          c.swing = sample.contact ? 'hit' : stroke.armed ? 'armed' : 'draw'
          c.back = sample.back
          c.power = sample.power
          if (sample.contact) {
            stopPointer()
            strikeNow(sample.power, e.pointerType === 'touch')
          }
        } else {
          if (distance !== lastDistance) {
            if (distance < lastDistance) {
              pullStart = e.timeStamp
              releaseSpeed.reset(distance, pullStart)
            }
            const speed = releaseSpeed.measure(distance, e.timeStamp, tuning.window)
            const draw = Math.max(0, distance - 8)
            c.power = strokePower(draw, speed, e.timeStamp - pullStart, touch, tuning, 'release')
            c.back = drawLength.value * reachRatio(draw, tuning)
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
            verticalSign * pan.filter(dx, dy),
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
    if (drag === 'place' || e.clientX !== x || e.clientY !== y) move(e)
    if (pointer !== e.pointerId) return
    if (drag === 'right') changeView(c.view === 'orbit' ? 'aim' : 'orbit')
    else if (drag === 'power') {
      if (c.locked && store.strokeMode === 'release' && c.power > 1) {
        c.delivering = true
        c.locked = false
        c.dragging = false
        releaseDraw = c.back
        releaseTouch = e.pointerType === 'touch'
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
    c.lift = DEFAULT_LIFT
    c.pitch = DEFAULT_PITCH
    autoAim()
    changeView('aim')
  }
  function key(e: KeyboardEvent) {
    if (store.home) return
    // Allow keyboard adjustment without also rotating the cue.
    if (
      e.type === 'keydown' &&
      e.target instanceof HTMLElement &&
      e.target.closest('.trainer') &&
      e.code.startsWith('Arrow')
    )
      return
    if (e.type === 'keyup') {
      keys.delete(e.code)
      if (e.code === 'Space' && c.locked) cancel()
      return
    }
    if (e.code === 'Escape' && !e.repeat) {
      if (store.panel === 'spin') {
        store.panel = ''
        return
      }
      const wasLocked = c.locked
      cancel()
      if (!wasLocked) store.panel = store.panel ? '' : 'settings'
      return
    }
    if (
      (store.panel === 'spin' || (c.locked && ready())) &&
      (e.code === 'KeyQ' || e.code === 'KeyE')
    ) {
      e.preventDefault()
      c.lift = clamp(
        Math.round(c.lift) + (e.code === 'KeyE' ? 1 : -1),
        DEFAULT_LIFT,
        MAX_MANUAL_LIFT,
      )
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
    if (e.code === 'KeyF') changeView('aim')
    if (e.code === 'KeyG') cycleGuide()
    if (e.code === 'KeyV') changeView(c.view === 'top' ? 'aim' : 'top')
    if (e.code === 'KeyR') recenter()
    if (e.code === 'KeyC') changeView(c.view === 'orbit' ? 'aim' : 'orbit')
  }
  function keyboard(dt: number) {
    const diff = (a: string, b: string) => Number(keys.has(a)) - Number(keys.has(b))
    if (keys.size && ready() && pointer === -1 && !c.locked) {
      if (c.view === 'orbit') {
        c.orbit += dt * diff('KeyD', 'KeyA') * 1.34
        c.moveZ = clamp(c.moveZ + dt * diff('KeyS', 'KeyW') * 1.4, MIN_ORBIT_MOVE, 0.78)
        const dx = diff('ArrowLeft', 'ArrowRight'),
          dy = diff('ArrowUp', 'ArrowDown')
        if (dx || dy) c.focus = view!.startPan()(dx * dt * 340, dy * dt * 340)
      } else {
        c.angle +=
          dt *
          (diff('KeyD', 'KeyA') + diff('ArrowRight', 'ArrowLeft')) *
          (keys.has('ShiftLeft') ? 0.041 : 0.94)
        if (c.view === 'aim')
          c.pitch = clamp(c.pitch + dt * diff('KeyW', 'KeyS') * 28, MIN_PITCH, MAX_PITCH)
        c.lift = clamp(c.lift + 24 * dt * diff('KeyE', 'KeyQ'), DEFAULT_LIFT, MAX_MANUAL_LIFT)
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
      c.lift = DEFAULT_LIFT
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
    if (net.active && net.state && !game.moving && !game.choice && game.winner < 0 && !net.paused) {
      if (net.ticket?.seat === game.turn) {
        if (!net.pending)
          room.broadcast(
            {
              revision: net.state.revision,
              angle: c.angle % (2 * Math.PI),
              lift: c.lift,
              spin: { ...c.spin },
              locked: c.locked || c.delivering,
              back: c.back,
              placement: c.placement ? { ...c.placement } : null,
            },
            now,
          )
      } else if (net.remote) {
        const a = net.remote
        // Follow the shortest arc when the cue crosses the zero direction.
        const delta = a.angle - c.angle
        const blend = 1 - Math.exp(-dt * 36)
        const turn = Math.atan2(Math.sin(delta), Math.cos(delta))
        if (Math.abs(turn) > 0.00001) c.angle += turn * blend
        c.spin = a.spin
        c.lift = a.lift
        if (Math.abs(a.back - c.back) > 0.00001) c.back += (a.back - c.back) * blend
        c.placement = a.placement
      }
    }
    if (!store.panel || (net.active && game.moving)) {
      if (game.computerTurn && !game.moving) computer(dt)
      keyboard(dt)
      if (shotDelay) {
        shotDelay = Math.max(0, shotDelay - dt)
        c.back = ((releaseDraw + REST_GAP) * shotDelay) / 0.19 - REST_GAP
        if (!shotDelay) strikeNow(c.power, releaseTouch)
      }
      if (game.moving) {
        acc += dt
        while (acc >= STEP && game.moving) {
          // The client only animates. Scoring and turn changes come from the server.
          if (net.active) step(game.balls, game.table, game.shot, hit)
          else game.advance(hit)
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
      view!.frame(store.panel ? 0 : dt, pose.value)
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
      // On hybrid devices edit the profile of the current input method.
      window.addEventListener(
        'pointerdown',
        (e) => {
          if (e.isPrimary) store.touch = e.pointerType === 'touch'
        },
        { ...opt, capture: true },
      )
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
            c.zoom = limitZoom(c.zoom + Math.sign(e.deltaY) * 0.065, c.view === 'orbit')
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
    room,
    game,
    c,
    pose,
    canvas,
    lobby,
    begin,
    reset,
    toggleStroke,
    editSpin,
    placing,
    placementError,
    nudgePlacement,
    clearPlacement,
    confirmPlacement,
    drawLength,
    liveTuning,
    previousShot,
    trial,
    cycleGuide,
    changeView,
    recenter,
    cancel,
  }
}
