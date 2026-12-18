<script setup lang="ts">
import { computed } from 'vue'
import { usePlay } from './play'
import { defaultTuning, tuningFields, strokePower, SpeedWindow, MAX_DRAG } from './stroke'

defineProps<{ live?: boolean }>()
const s = usePlay()
const device = computed(() => (s.touch ? 'touch' : 'mouse'))
const profile = computed(() => s.tuning[device.value])
function preview(ms: number) {
  // A repeatable example with a faster finish than start.
  const pixels = MAX_DRAG * 0.55
  const samples = new SpeedWindow()
  samples.reset(0, 0)
  samples.measure(pixels * 0.4, ms * 0.6, profile.value.window)
  const speed = samples.measure(pixels, ms, profile.value.window)
  return strokePower(pixels, speed, ms, device.value === 'touch', profile.value, s.strokeMode)
}
</script>
<template>
  <h2 v-if="!live">{{ s.touch ? '触屏' : '鼠标' }}运杆调校</h2>
  <p v-if="!live" class="stroke-help">
    减少「距离影响」可让短杆更有力。提高「用时影响」会减弱慢杆，缩短测速时长会更看重最后的加速。
  </p>
  <label v-for="[key, name, min, max, step, unit] in tuningFields" :key="key">
    <span>{{ name }}</span>
    <input
      type="range"
      :aria-label="name"
      :min="min"
      :max="max"
      :step="step"
      v-model.number="profile[key]"
    />
    <b>{{ profile[key] }}{{ unit }}</b>
  </label>
  <section v-if="!live" class="preview">
    <span>滑动默认满杆距离的 55% · {{ s.strokeMode === 'swing' ? '前推' : '松手' }}力度预估</span>
    <div>
      <span v-for="ms in [240, 150, 90]" :key="ms"
        >{{ ms }} ms <strong>{{ preview(ms) }}%</strong></span
      >
    </div>
  </section>
  <button @click="s.tuning[device] = defaultTuning(device === 'touch')">恢复当前设备默认值</button>
  <button v-if="!live" class="gold" @click="s.panel = 'settings'">返回设置</button>
</template>

<style scoped>
.preview div {
  display: flex;
  gap: 8px;
  justify-content: space-between;
}
label span {
  width: 6.5em;
}
label b {
  width: 4em;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
label input {
  flex: 1;
  min-width: 0;
  width: 0;
  touch-action: none;
}
.preview {
  margin-top: 12px;
  padding: 12px;
  font-size: 12px;
  border-radius: 12px;
  background: #fff1;
  color: #e2f4f8;
}
.preview div {
  margin-top: 9px;
}
.preview strong {
  display: block;
  color: var(--highlight);
  font-size: 18px;
  margin-top: 4px;
}
</style>
