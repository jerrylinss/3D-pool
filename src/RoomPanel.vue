<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue'
import { chaseCounts } from './model'
import { Copy, LockKeyhole, UsersRound, X } from 'lucide-vue-next'
import { guides, type Guide } from '../shared/room'
import type { useRoom } from './online'
const { room } = defineProps<{ room: ReturnType<typeof useRoom> }>()
const { net, enter, ready, leave } = room
const form = reactive({ ...net.draft, chase: { ...net.draft.chase } })
const modes = [
  [8, '中式八球'],
  [9, '美式九球'],
  ['chase', '追分'],
] as const
const settings = computed(() => net.state?.rules ?? form)
const limits = [
  ['seconds', '每杆秒数', 600, [15, 30, 60]],
  ['rounds', '总局数', 99, [3, 5, 9]],
] as const
const valid = computed(() =>
  limits.every(([key, , max]) => Number.isInteger(form[key]) && form[key] >= 0 && form[key] <= max),
)
const scoring = [
  ['big', '大金'],
  ['golden', '黄金9'],
  ['small', '小金'],
  ['normal', '普胜'],
  ['foul', '犯规'],
] as const
const selected = ref<Guide | null>(null)
const guideGroup = ref<HTMLElement>()
const attempted = ref(false)
const missingGuide = computed(() => attempted.value && selected.value === null)
async function createRoom() {
  if (selected.value === null) {
    attempted.value = true
    await nextTick()
    guideGroup.value?.focus({ preventScroll: true })
    guideGroup.value?.scrollIntoView({ block: 'nearest' })
    return
  }
  if (valid.value) await enter({ type: 'create', guide: selected.value, rules: form })
}
const editing = ref('')
const copied = ref(false)
const link = ref<HTMLInputElement>()
async function copy() {
  link.value?.select()
  try {
    await navigator.clipboard.writeText(net.invitation)
    copied.value = true
  } catch {
    copied.value = false
  }
}
</script>
<template>
  <div class="room-screen">
    <section
      class="room-card"
      :class="{ building: !net.state && !net.pending }"
      role="dialog"
      aria-modal="true"
      aria-label="好友对战"
    >
      <button class="dismiss" aria-label="关闭好友对战" v-if="!net.state" @click="leave">
        <X />
      </button>
      <div class="room-title">
        <UsersRound />好友对战
        <span v-if="net.state">{{
          settings.mode === 'chase'
            ? settings.chase.count + ' 球追分'
            : settings.mode === 9
              ? '美式九球'
              : '中式八球'
        }}</span>
      </div>
      <p v-if="net.error" role="alert">{{ net.error }}</p>
      <template v-if="net.state && net.ticket">
        <h3><LockKeyhole :size="17" />{{ guides[net.state.guide] }}</h3>
        <p class="rule-summary">
          {{ settings.seconds ? '每杆 ' + settings.seconds + ' 秒' : '不限时' }} ·
          {{ settings.rounds ? '共 ' + settings.rounds + ' 局' : '不限局数' }}
        </p>
        <p v-if="settings.mode === 'chase'" class="points-summary">
          <span v-for="[k, n] in scoring" :key="k">{{ n }} {{ settings.chase[k] }}</span>
        </p>
        <div class="seats">
          <div v-for="seat in [0, 1]" :key="seat">
            <strong
              >{{ seat === 0 ? '房主' : '好友'
              }}{{ seat === net.ticket.seat ? '（你）' : '' }}</strong
            >
            <small>{{
              !net.state.present[seat] ? '等待连接' : net.state.ready[seat] ? '已确认' : '待确认'
            }}</small>
          </div>
        </div>
        <template v-if="net.invitation">
          <p>把一次性邀请链接发给好友，10 分钟内有效。</p>
          <div class="share">
            <input
              ref="link"
              readonly
              aria-label="邀请链接"
              :value="net.invitation"
              @click="link?.select()"
            />
            <button @click="copy"><Copy :size="16" />{{ copied ? '已复制' : '复制' }}</button>
          </div>
        </template>
        <button
          class="primary"
          :disabled="net.paused || net.pending || net.state.ready[net.ticket.seat]"
          @click="ready"
        >
          {{
            net.paused
              ? '等待好友连接'
              : net.state.ready[net.ticket.seat]
                ? '等待对方确认'
                : '确认设置并准备'
          }}
        </button>
        <button class="back" @click="leave">退出并结束房间</button>
      </template>
      <p v-else-if="net.pending">正在连接房间…</p>
      <template v-else>
        <div>
          <h3>玩法</h3>
          <div class="options compact">
            <button
              v-for="[key, name] in modes"
              :key="key"
              :aria-pressed="form.mode === key"
              @click="form.mode = key"
            >
              {{ name }}
            </button>
          </div>
          <template v-if="form.mode === 'chase'">
            <div class="options compact counts">
              <button
                v-for="count in chaseCounts"
                :key="count"
                :aria-pressed="form.chase.count === count"
                @click="form.chase.count = count"
              >
                {{ count }} 球
              </button>
            </div>
            <details>
              <summary>追分计分</summary>
              <div class="points-summary">
                <label v-for="[k, n] in scoring" :key="k"
                  >{{ n
                  }}<input
                    v-model.number="form.chase[k]"
                    type="number"
                    inputmode="numeric"
                    :min="k === 'foul' ? 0 : 1"
                    max="99"
                /></label>
              </div>
            </details>
          </template>
        </div>
        <div
          ref="guideGroup"
          class="guide-group"
          :class="{ invalid: missingGuide }"
          tabindex="-1"
          role="group"
          aria-label="瞄准辅助"
          :aria-invalid="missingGuide"
          :aria-describedby="missingGuide ? 'guide-error' : undefined"
        >
          <h3 id="guide-title">
            瞄准辅助
            <span v-if="missingGuide" id="guide-error" role="alert">请先选择辅助线模式</span>
            <span v-else-if="selected === null" class="required">必选</span>
          </h3>
          <div class="options">
            <button
              v-for="(name, i) in guides"
              :key="name"
              :aria-pressed="selected === i"
              @click="selected = i as Guide"
            >
              <strong>{{ name.split(' · ')[0] }}</strong>
              <small>{{ name.split(' · ')[1] }}</small>
            </button>
          </div>
        </div>
        <div v-for="[key, title, max, presets] in limits" :key="key" class="limit">
          <h3>{{ title }}</h3>
          <div class="options compact">
            <button
              v-for="n in [0, ...presets]"
              :key="n"
              :aria-pressed="form[key] === n"
              @click="form[key] = n"
            >
              {{ n || '不限' }}
            </button>
            <input
              type="number"
              :aria-label="'自定义' + title"
              :class="{ custom: form[key] > 0 && !presets.some((n) => n === form[key]) }"
              placeholder="自定"
              inputmode="numeric"
              min="0"
              :max="max"
              :value="
                editing === key || !presets.some((n) => n === form[key]) ? form[key] || '' : ''
              "
              @focus="editing = key"
              @blur="editing = ''"
              @input="form[key] = Number(($event.target as HTMLInputElement).value)"
            />
          </div>
        </div>
        <p v-if="!valid" role="alert">时间可填 1–600 秒，局数可填 1–99 局，留空不限。</p>
        <button class="primary" :disabled="!valid" @click="createRoom">
          创建好友房
        </button>
        <button class="back" @click="leave">返回菜单</button>
      </template>
    </section>
  </div>
</template>
<style scoped>
.room-screen {
  -webkit-tap-highlight-color: transparent;
  position: fixed;
  inset: 0;
  z-index: 10;
  background: #0534469c;
  backdrop-filter: blur(10px);
  display: grid;
  place-items: center;
  padding: 16px;
  overflow: auto;
  color: var(--ink);
}
.room-card {
  width: min(100%, 420px);
  position: relative;
  background: #f9feff;
  border: 1px solid white;
  box-shadow: 0 20px 64px #03394955;
  border-radius: 24px;
  padding: clamp(20px, 5vw, 30px);
  min-width: 0;
}
.room-title,
h3,
.share,
.seats,
.options {
  display: flex;
  gap: 10px;
  align-items: center;
}
.room-title {
  font-size: 21px;
  font-weight: bold;
}
.room-title span {
  font-size: 12px;
  color: var(--accent);
  background: #d1f6fa;
  border-radius: 12px;
  padding: 5px 9px;
}
.dismiss {
  position: absolute;
  top: 20px;
  right: 18px;
  width: 36px;
  height: 36px;
  justify-content: center;
}
h3 {
  font-size: 16px;
  margin: 22px 0 12px;
}
p {
  font-size: 14px;
  line-height: 1.65;
  color: var(--muted);
}
[role='alert'] {
  color: #b33620;
}
.guide-group {
  scroll-margin-block: 18px;
}
.guide-group:focus {
  outline: none;
}
#guide-title span {
  font-size: 13px;
}
.required {
  color: var(--accent);
  font-weight: 500;
}
.invalid .options {
  outline: 2px solid #db5c44;
  outline-offset: 3px;
  border-radius: 13px;
}
.options button,
.seats div {
  flex: 1;
  display: grid;
  gap: 5px;
  justify-items: center;
  min-height: 69px;
  background: var(--tint);
  padding: 11px 2px;
  border-radius: 13px;
}
small {
  opacity: 0.86;
}
button:hover {
  color: var(--accent);
}
.options [aria-pressed='true'],
.primary,
.share button {
  background: var(--primary);
  color: var(--on-primary);
  font-weight: 700;
}
.share button,
.primary,
.back {
  border-radius: 12px;
  min-height: 44px;
  justify-content: center;
  gap: 5px;
}
.room-card .compact button {
  min-height: 40px;
  align-items: center;
  font-size: 14px;
  padding: 6px 1px;
}
.compact {
  gap: 6px;
}
.counts,
details {
  margin-top: 10px;
}
details {
  font-size: 14px;
  cursor: pointer;
}
.compact input,
.points-summary input {
  width: 100%;
  text-align: center;
  font-size: 16px;
  padding: 8px 2px;
  min-height: 40px;
}
.compact input {
  flex: 0 0 19%;
}
.compact .custom {
  border-color: var(--primary);
  background: #e3fcff;
  font-weight: bold;
}
.points-summary {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 12px;
}
.points-summary label {
  flex: 1;
  min-width: 40px;
  text-align: center;
  padding-top: 10px;
}
.points-summary input {
  margin-top: 6px;
}
.limit h3 {
  font-size: 14px;
  margin: 16px 0 8px;
}
.rule-summary {
  margin-top: 0;
}
@media (max-width: 380px) {
  .room-card {
    padding: 16px;
  }
  .room-screen {
    padding: 9px;
  }
  .compact {
    gap: 4px;
  }
}
.share button {
  padding: 0 12px;
}
input {
  min-width: 0;
  flex: 1;
  border: 1px solid var(--outline);
  border-radius: 10px;
  padding: 12px 9px;
  user-select: all;
  color: var(--ink);
}
.primary,
.back {
  width: 100%;
}
.primary {
  background: var(--primary-fill);
  margin-top: 18px;
  font-weight: bold;
}
.primary:disabled {
  background: #d7e9ed;
  color: var(--muted);
  cursor: default;
}
.back {
  font-size: 14px;
  margin-top: 6px;
}
@media (orientation: landscape) and (min-width: 540px) and (max-height: 560px) {
  .room-screen {
    padding: 8px;
  }
  .room-card {
    padding: 16px;
  }
  .room-card.building {
    width: min(100%, 720px);
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px 22px;
  }
  .building .room-title,
  .building [role='alert'] {
    grid-column: 1/-1;
  }
  .building h3 {
    margin: 0 0 6px;
    font-size: 14px;
  }
  .building .options {
    gap: 4px;
  }
  .building .primary,
  .building .back {
    margin: 0;
  }
  .dismiss {
    top: 9px;
    right: 12px;
  }
  .building .compact button {
    font-size: 13px;
  }
  .building .compact input {
    flex-basis: 22%;
  }
  .building .points-summary {
    gap: 3px;
  }
  .building details,
  .building .counts {
    margin-top: 6px;
  }
}
</style>
