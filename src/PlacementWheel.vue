<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { ChevronUp } from 'lucide-vue-next'

const emit = defineEmits<{ move: [x: number, y: number] }>()
let pointer = -1,
  frame = 0,
  started = 0,
  last = 0
const x = ref(0),
  y = ref(0)
function step(distance: number) {
  const length = Math.hypot(x.value, y.value)
  if (length > 0) emit('move', (distance * x.value) / length, (distance * y.value) / length)
}
function tick(now: number) {
  if (now - started >= 200) {
    const tilt = Math.min(1, Math.hypot(x.value, y.value) / 32)
    step(Math.min(50, now - last) * 0.00008 * tilt)
  }
  last = now
  frame = requestAnimationFrame(tick)
}
function tilt(e: PointerEvent) {
  if (e.pointerId !== pointer) return
  const b = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const dx = e.clientX - b.left - b.width / 2,
    dy = e.clientY - b.top - b.height / 2
  const length = Math.hypot(dx, dy)
  const scale = length < 5 ? 0 : Math.min(1, 32 / length)
  x.value = dx * scale
  y.value = dy * scale
}
function start(e: PointerEvent) {
  if (pointer >= 0 || !e.isPrimary || e.button !== 0) return
  pointer = e.pointerId
  ;(e.currentTarget as HTMLElement).setPointerCapture(pointer)
  tilt(e)
  step(0.001)
  started = last = performance.now()
  frame = requestAnimationFrame(tick)
}
function stop(e?: PointerEvent) {
  if (e && pointer !== e.pointerId) return
  cancelAnimationFrame(frame)
  x.value = y.value = 0
  pointer = -1
}
onBeforeUnmount(stop)
</script>
<template>
  <div
    class="place-wheel glass"
    role="group"
    aria-label="微调母球位置"
    @pointerdown.prevent="start"
    @pointermove="tilt"
    @pointerup="stop"
    @pointercancel="stop"
    @lostpointercapture="stop"
    @contextmenu.prevent
  >
    <ChevronUp
      v-for="i in 4"
      :key="i"
      :size="18"
      :style="{ transform: 'rotate(' + 90 * i + 'deg) translateY(-210%)' }"
    />
    <span :style="{ transform: 'translate(' + x * 0.7 + 'px,' + y * 0.7 + 'px)' }">微调</span>
  </div>
</template>
<style scoped>
.place-wheel {
  position: absolute;
  bottom: var(--bottom);
  left: var(--left);
  display: grid;
  place-items: center;
  width: 104px;
  height: 104px;
  border-radius: 50%;
  box-shadow:
    inset 0 0 0 5px #05273352,
    0 4px 18px #0004;
  color: var(--highlight);
  touch-action: none;
  -webkit-touch-callout: none;
}
.place-wheel > * {
  position: absolute;
  pointer-events: none;
}
span {
  background: radial-gradient(at 42% 20%, #baf9ff, var(--primary));
  color: var(--on-primary);
  border: 1px solid #91f0fe;
  font-size: 12px;
  font-weight: bold;
  border-radius: 50%;
  width: 47px;
  line-height: 45px;
  text-align: center;
  box-shadow: 0 3px 9px #160f0788;
}
</style>
