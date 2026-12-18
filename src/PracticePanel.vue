<script setup lang="ts">
import { ref, onMounted, onUnmounted, nextTick } from 'vue'
import { GripHorizontal, Minus, Plus, X } from 'lucide-vue-next'
import { clamp } from './model'
import { usePlay } from './play'
import StrokeSettings from './StrokeSettings.vue'

defineProps<{ previous: { power: number; speed: number } | null }>()
defineEmits<{ trial: [action: 'start' | 'retry' | 'leave']; close: [] }>()
const s = usePlay()
const panel = ref<HTMLElement>()
const collapsed = ref(false)
const pos = ref<{ left: string; top: string }>()
let offsetX = 0,
  offsetY = 0
function place(x: number, y: number) {
  const el = panel.value!
  pos.value = {
    left: clamp(x, 6, innerWidth - el.offsetWidth - 6) + 'px',
    top: clamp(y, 6, innerHeight - el.offsetHeight - 6) + 'px',
  }
}
function grab(e: PointerEvent) {
  if (!e.isPrimary || e.button !== 0) return
  const el = e.currentTarget as HTMLElement
  el.setPointerCapture(e.pointerId)
  const box = panel.value!.getBoundingClientRect()
  offsetX = e.clientX - box.left
  offsetY = e.clientY - box.top
}
function drag(e: PointerEvent) {
  if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId))
    place(e.clientX - offsetX, e.clientY - offsetY)
}
async function fold() {
  collapsed.value = !collapsed.value
  await nextTick()
  if (pos.value && panel.value) place(panel.value.offsetLeft, panel.value.offsetTop)
}
function resetPosition() {
  pos.value = undefined
}
onMounted(() => window.addEventListener('resize', resetPosition))
onUnmounted(() => window.removeEventListener('resize', resetPosition))
</script>
<template>
  <aside ref="panel" class="trainer glass" aria-label="实时运杆调校" :style="pos">
    <div class="handle">
      <strong @pointerdown="grab" @pointermove="drag" title="拖动悬浮窗"
        ><GripHorizontal :size="17" />{{ s.touch ? '触屏' : '鼠标' }}运杆调校</strong
      >
      <button :aria-label="collapsed ? '展开调校' : '收起调校'" @click="fold">
        <Plus v-if="collapsed" :size="16" /><Minus v-else :size="16" />
      </button>
      <button aria-label="关闭调校" @click="$emit('close')"><X :size="17" /></button>
    </div>
    <div class="reading" v-if="previous">
      上一杆 <b>{{ previous.power }}%</b> 初速 <b>{{ previous.speed.toFixed(2) }} m/s</b>
    </div>
    <div v-show="!collapsed" class="options">
      <div class="trial-actions" :inert="s.c.locked || s.c.delivering">
        <template v-if="s.game.testing">
          <button @click="$emit('trial', 'retry')">原位重试</button>
          <button @click="$emit('trial', 'leave')">返回原局</button>
        </template>
        <button v-else :disabled="s.game.moving || !!s.game.hand" @click="$emit('trial', 'start')">
          单球试杆
        </button>
      </div>
      <small>{{
        s.game.testing ? '停稳后重摆，保留打点和仰角' : '保留当前球局，试打固定直球'
      }}</small>
      <StrokeSettings live />
    </div>
  </aside>
</template>
<style scoped>
.trainer {
  position: absolute;
  right: var(--right, var(--gap));
  top: 135px;
  z-index: 4;
  width: min(306px, 94vw);
  max-height: calc(100dvh - 320px);
  display: flex;
  flex-direction: column;
  padding: 0 12px 10px;
  background: #0b2331f5;
  border-radius: 17px;
  font-size: 13px;
  box-shadow: 0 8px 30px #0005;
  font-variant-numeric: tabular-nums;
}
.handle,
.handle strong,
.reading,
.trial-actions,
.trainer :deep(label) {
  display: flex;
  align-items: center;
  gap: 6px;
}
.handle strong {
  flex: 1;
  height: 42px;
  cursor: move;
  touch-action: none;
  font-size: 15px;
}
.handle button {
  width: 32px;
  height: 32px;
}
.reading {
  justify-content: space-between;
  font-size: 12px;
  padding-bottom: 7px;
}
.reading b {
  color: var(--highlight);
  font-size: 14px;
}
.options {
  overflow-y: auto;
  overscroll-behavior: contain;
  touch-action: pan-y;
}
.options :deep(button) {
  height: 34px;
  width: 100%;
  border-radius: 9px;
  border: 1px solid var(--edge);
  font-size: 13px;
  margin: 0;
}
.trial-actions button:first-child {
  background: var(--highlight);
  color: var(--on-primary);
  font-weight: bold;
}
.trial-actions[inert],
.trial-actions button:disabled {
  opacity: 0.55;
}
small {
  display: block;
  color: #c3e2eb;
  font-size: 12px;
  text-align: center;
  margin: 7px 0 10px;
}
.trainer :deep(label) {
  height: 37px;
  border-bottom: 1px solid #fff1;
}
.trainer :deep(input) {
  height: 30px;
}
.options :deep(> button) {
  margin-top: 8px;
}
@media (max-width: 750px), (max-height: 590px) {
  .trainer {
    width: min(290px, 90vw);
    top: calc(var(--top, 0px) + 90px);
    max-height: calc(100dvh - 106px);
  }
  .handle strong {
    height: 35px;
    font-size: 14px;
  }
  .options :deep(button) {
    height: 31px;
  }
  small {
    display: none;
  }
  .trial-actions {
    margin-bottom: 6px;
  }
  .options :deep(> button) {
    margin-top: 3px;
  }
  .trainer :deep(label) {
    height: 32px;
  }
}
@media (orientation: portrait) and (max-width: 750px) {
  .trainer {
    top: calc(var(--top, 0px) + 103px);
    left: var(--left, var(--gap));
    max-height: 42dvh;
  }
}
@media (orientation: landscape) and (max-height: 590px) {
  .trainer {
    width: min(290px, 44vw);
    left: var(--left, var(--gap));
    top: calc(var(--top, 0px) + 42px);
    max-height: calc(100dvh - var(--top, 0px) - var(--bottom, 0px) - 112px);
  }
  .trainer :deep(label) {
    height: 30px;
    font-size: 12px;
  }
}
</style>
