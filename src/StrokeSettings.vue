<script setup lang="ts">
import { ref, computed } from 'vue'
import { usePlay } from './play'
import { defaultTuning, tuningFields, strokePower, SpeedWindow, MAX_DRAG } from './stroke'

defineProps<{ live?: boolean }>()
const s = usePlay()
const selected = ref('distance')
const device = ref<'touch' | 'mouse'>(s.touch ? 'touch' : 'mouse')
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
  <h2 v-if="!live">运杆调校</h2>
  <div class="profiles">
    <button :aria-pressed="device === 'mouse'" @click="device = 'mouse'">鼠标</button>
    <button :aria-pressed="device === 'touch'" @click="device = 'touch'">触屏</button>
  </div>
  <p v-if="!live" class="stroke-help">
    两端分别保存。减少「距离影响」可让短杆更有力。提高「用时影响」会减弱慢杆，缩短测速时长会更看重最后的加速。
  </p>
  <select v-if="live" class="param" aria-label="选择调校参数" v-model="selected">
    <option v-for="[key, name] in tuningFields" :key="key" :value="key">{{ name }}</option>
  </select>
  <label
    v-for="[key, name, min, max, step, unit] in tuningFields"
    :key="key"
    :class="{ selected: key === selected }"
  >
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
.param {
  display: none;
}
@media (max-width: 750px), (max-height: 590px) {
  .param {
    display: block;
    width: 100%;
    margin: 6px 0 0;
    font-size: 14px;
  }
  .param ~ label:not(.selected),
  .param ~ label span {
    display: none;
  }
}
.profiles,
.preview div {
  display: flex;
  gap: 8px;
  justify-content: space-between;
}
.profiles button[aria-pressed='true'] {
  background: #f3cd8724;
  color: var(--gold);
  border-color: var(--gold);
}
.dialog .profiles button {
  margin: 0;
  height: 38px;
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
  color: #e5e1d8;
}
.preview div {
  margin-top: 9px;
}
.preview strong {
  display: block;
  color: var(--gold);
  font-size: 18px;
  margin-top: 4px;
}
</style>
