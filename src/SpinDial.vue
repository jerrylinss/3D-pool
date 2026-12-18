<script setup lang="ts">
import type { Point } from './model'
const props = defineProps<{
  requested: Point
  actual: Point
  adjusted: boolean
  compact?: boolean
}>()
const emit = defineEmits<{ pick: [point: Point]; expand: [] }>()
let start: PointerEvent | undefined
let dragged = false

function down(e: PointerEvent) {
  if (!e.isPrimary || e.button !== 0) return
  if (props.compact && e.pointerType !== 'touch') return
  start = e
  dragged = false
  const dial = e.currentTarget as HTMLElement
  dial.setPointerCapture(e.pointerId)
  if (!props.compact) pick(e)
}

function pick(e: PointerEvent) {
  if (!start || e.pointerId !== start.pointerId) return
  if (props.compact && !dragged) {
    if (Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) < 5) return
    dragged = true
  }
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const x = (e.clientX - r.left - r.width / 2) / (0.36 * r.width)
  const z = (r.top + r.height / 2 - e.clientY) / (0.36 * r.height)
  const length = Math.hypot(x, z)
  const scale = length < 0.1 ? 0 : 1 / Math.max(length, 1)
  emit('pick', { x: x * scale, z: z * scale })
}

function finish(e: PointerEvent) {
  if (!start || e.pointerId !== start.pointerId) return
  if (e.type === 'pointerup') pick(e)
  if (props.compact && !dragged && e.type === 'pointerup' && e.timeStamp - start.timeStamp <= 300)
    emit('expand')
  start = undefined
}

function click(e: MouseEvent) {
  // Touch taps are handled on release. Keep mouse and keyboard activation.
  if (props.compact && (!(e instanceof PointerEvent) || e.pointerType !== 'touch')) emit('expand')
}
</script>

<template>
  <button
    class="dial"
    @touchstart.prevent
    @pointerdown="down"
    @pointermove="pick"
    @pointerup="finish"
    @pointercancel="finish"
    @lostpointercapture="finish"
    @click="click"
  >
    <span class="cueball"></span>
    <i
      v-if="adjusted"
      class="requested"
      :style="{ left: 50 + requested.x * 36 + '%', top: 50 - requested.z * 36 + '%' }"
    ></i>
    <i :style="{ left: 50 + actual.x * 36 + '%', top: 50 - actual.z * 36 + '%' }"></i>
  </button>
</template>
