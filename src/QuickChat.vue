<script setup lang="ts">
import { ref, watch, onBeforeUnmount } from 'vue'
import { MessageCircleMore } from 'lucide-vue-next'
import { quickLines, type Seat } from '../shared/room'
import type { useRoom } from './online'

const { room } = defineProps<{ room: ReturnType<typeof useRoom> }>()
const open = ref(false)
const cooldown = ref(false)
let timer = 0
const messages = ref<{ id: number; key: number; seat: Seat }[]>([])
watch(
  () => room.net.line,
  (line) => {
    if (line) messages.value = [...messages.value.slice(-7), line]
  },
)
function say(id: number) {
  if (cooldown.value || room.net.paused) return
  room.say(id)
  open.value = false
  cooldown.value = true
  timer = window.setTimeout(() => (cooldown.value = false), 1600)
}
onBeforeUnmount(() => clearTimeout(timer))
</script>
<template>
  <button class="icon glass" title="快捷弹幕" :aria-expanded="open" @click="open = !open">
    <MessageCircleMore />
  </button>
  <div v-if="open" class="dismiss-chat" @pointerdown.prevent="open = false"></div>
  <div v-if="open" class="phrases glass" aria-label="预设弹幕">
    <button
      v-for="(text, i) in quickLines"
      :key="i"
      :disabled="cooldown || room.net.paused"
      @click="say(i)"
    >
      {{ text }}
    </button>
  </div>
  <div class="barrage" aria-live="polite">
    <div
      v-for="m in messages"
      :key="m.key"
      class="chat-line"
      :class="{ mine: m.seat === room.net.ticket?.seat }"
      :style="{ top: (m.seat * 2 + (Math.floor(m.key / 2) % 2)) * 30 + 'px' }"
      @animationend="messages = messages.filter((x) => x.key !== m.key)"
    >
      <strong>{{ m.seat === room.net.ticket?.seat ? '我' : '好友' }}</strong
      >{{ quickLines[m.id] }}
    </div>
  </div>
</template>
<style scoped>
.dismiss-chat {
  position: fixed;
  inset: 0;
  z-index: 4;
}
.phrases {
  position: absolute;
  top: 100%;
  right: 0;
  display: grid;
  grid-template-columns: 1fr 1fr;
  padding: 9px;
  gap: 6px;
  border-radius: 18px;
  z-index: 5;
  width: min(270px, 88vw);
}
.phrases button {
  background: #ffffff0e;
  border-radius: 12px;
  font-size: 14px;
  min-height: 44px;
}
.phrases button:disabled {
  opacity: 0.55;
}
.barrage {
  position: fixed;
  top: clamp(95px, 23vh, 200px);
  left: 0;
  right: 0;
  pointer-events: none;
  height: 124px;
  overflow: hidden;
}
.chat-line {
  position: absolute;
  white-space: nowrap;
  left: 100%;
  font-size: 15px;
  font-weight: bold;
  text-shadow: 0 1px 4px black;
  line-height: 28px;
  border-radius: 16px;
  padding: 0 12px;
  background: #061b29cd;
  animation: drift 5s linear forwards;
}
.chat-line strong {
  margin-right: 10px;
  color: #ffffff;
  font-size: 12px;
}
.mine strong {
  color: var(--highlight);
}
@keyframes drift {
  to {
    transform: translateX(calc(-100vw - 100%));
  }
}
@media (prefers-reduced-motion: reduce) {
  .chat-line {
    left: 50%;
    transform: translateX(-50%);
    animation: fade 3s forwards;
  }
  @keyframes fade {
    80% {
      opacity: 1;
    }
    100% {
      opacity: 0;
    }
  }
}
</style>
