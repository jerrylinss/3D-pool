<script setup lang="ts">
import { reactive, ref } from 'vue'
import {
  ArrowRight,
  ArrowLeft,
  BookOpen,
  Bot,
  UsersRound,
  Target,
  X,
  RotateCcw,
} from 'lucide-vue-next'
import { defaultChase, type Setup } from './game'
import { chaseCounts } from './model'
import Rules from './Rules.vue'
import Cover from './Cover.vue'

const props = defineProps<{ setup: Setup; resume: boolean }>()
const emit = defineEmits<{ start: [setup: Setup]; resume: [] }>()
const form = reactive({ ...props.setup, chase: { ...props.setup.chase } })
const modes = [
  [8, '中式八球', '8'],
  [9, '美式九球', '9'],
  ['chase', '追分', '1'],
] as const
const players = [
  ['local', '双人对战', UsersRound],
  ['bot', '人机对战', Bot],
  ['practice', '自由练习', Target],
] as const
const levels = [
  ['easy', '简单'],
  ['normal', '标准'],
  ['hard', '困难'],
] as const
const scores = [
  ['big', '大金'],
  ['golden', '黄金9'],
  ['small', '小金'],
  ['normal', '普胜'],
  ['foul', '犯规'],
] as const
const rules = ref<HTMLDialogElement>()
function launch() {
  emit('start', { ...form, chase: { ...form.chase } })
}
</script>
<template>
  <div class="lobby">
    <div
      class="layout"
      :class="{ extended: form.mode === 'chase' && form.opponent !== 'practice' }"
    >
      <section class="hero">
        <div class="wordmark">
          <h1>菜鸟<i>桌球</i></h1>
          <span>3D 桌球俱乐部</span>
        </div>
        <Cover />
      </section>
      <form class="setup" @submit.prevent="launch">
        <div class="heading">
          <h2>对局设置</h2>
          <button type="button" @click="rules?.showModal()"><BookOpen />玩法说明</button>
        </div>
        <div class="picks" role="group" aria-label="游戏模式">
          <button
            type="button"
            v-for="[key, name, num] in modes"
            :key="key"
            :data-mode="key"
            :aria-pressed="form.mode === key"
            @click="form.mode = key"
          >
            <i aria-hidden="true">{{ num }}</i
            >{{ name }}
          </button>
        </div>
        <div class="segments players" role="group" aria-label="对战方式">
          <button
            type="button"
            v-for="[key, name, icon] in players"
            :key="key"
            :data-player="key"
            :aria-pressed="form.opponent === key"
            @click="form.opponent = key"
          >
            <component :is="icon" />{{ name }}
          </button>
        </div>
        <div v-if="form.opponent === 'bot'" class="line difficulty">
          <span>人机难度</span>
          <div class="segments">
            <button
              type="button"
              v-for="[key, name] in levels"
              :key="key"
              :aria-pressed="form.difficulty === key"
              @click="form.difficulty = key"
            >
              {{ name }}
            </button>
          </div>
        </div>
        <div v-if="form.mode !== 9" class="line pockets">
          <span>中式袋口</span>
          <div class="segments">
            <button type="button" :aria-pressed="!form.wide" @click="form.wide = false">
              标准 85 mm
            </button>
            <button type="button" :aria-pressed="form.wide" @click="form.wide = true">
              宽袋 96 mm
            </button>
          </div>
        </div>
        <div v-else class="line"><span>美式袋口</span><span>角袋 115 mm · 中袋 127 mm</span></div>
        <template v-if="form.mode === 'chase'">
          <div class="line count">
            <span>目标球数</span>
            <div class="segments">
              <button
                type="button"
                v-for="n in chaseCounts"
                :key="n"
                :aria-pressed="form.chase.count === n"
                @click="form.chase.count = n"
              >
                {{ n }}
              </button>
            </div>
          </div>
          <template v-if="form.opponent !== 'practice'">
            <div class="line points">
              <span>追分分值</span>
              <button
                type="button"
                class="defaults"
                @click="form.chase = { ...defaultChase, count: form.chase.count }"
              >
                <RotateCcw />恢复默认
              </button>
            </div>
            <div class="values">
              <label v-for="[key, name] in scores" :key="key"
                >{{ name }}
                <input
                  required
                  type="number"
                  inputmode="numeric"
                  :min="key === 'foul' ? 0 : 1"
                  max="99"
                  step="1"
                  v-model.number="form.chase[key]"
                />
              </label>
            </div>
          </template>
        </template>
        <button class="launch" type="submit">
          {{ resume ? '开始新对局' : '开始游戏' }}<ArrowRight />
        </button>
        <button class="resume" type="button" v-if="resume" @click="emit('resume')">
          <ArrowLeft />返回当前对局
        </button>
      </form>
    </div>
    <dialog ref="rules" class="dialog glass" @click.self="rules?.close()">
      <button type="button" class="close" aria-label="关闭说明" @click="rules?.close()">
        <X />
      </button>
      <Rules :mode="form.mode" :chase="form.chase" :practice="form.opponent === 'practice'" />
    </dialog>
  </div>
</template>
<style scoped>
.lobby {
  position: fixed;
  inset: 0;
  z-index: 8;
  overflow: auto;
  overscroll-behavior: contain;
  background:
    linear-gradient(110deg, transparent 35%, #aadacdf0 95%),
    radial-gradient(ellipse 63% 76% at 26% 59%, #f6ffef, #b5ebdc 42%, #8cd4c3 75%, #77c4b5);
  --accent: #096457;
  --gold: #965410;
  color: #133f38;
  display: grid;
  padding: max(24px, env(safe-area-inset-top)) max(5vw, env(safe-area-inset-right))
    max(24px, env(safe-area-inset-bottom)) max(5vw, env(safe-area-inset-left));
}
.lobby:before {
  content: '';
  position: fixed;
  inset: 0;
  pointer-events: none;
  opacity: 0.15;
  mix-blend-mode: overlay;
  background: url("data:image/svg+xml,%3Csvg viewBox='0 0 160 160' width='160' height='160' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
}
.layout {
  position: relative;
  align-self: center;
  justify-self: center;
  width: min(100%, 1190px);
  display: grid;
  grid-template-columns: 1fr min(44%, 490px);
  align-items: center;
  gap: 4%;
}
.hero {
  position: relative;
  display: grid;
  align-items: center;
  justify-items: center;
  container-type: inline-size;
}
.wordmark {
  position: relative;
  z-index: 1;
  text-align: center;
  filter: drop-shadow(1px 6px 10px #12463c33);
  transform: rotate(-5deg);
}
h1 {
  font:
    1000 15.2cqw/1.1 'Microsoft YaHei',
    sans-serif;
  letter-spacing: 0.025em;
  margin: 0;
  color: #084e45;
  -webkit-text-stroke: 0.037em;
  text-shadow: 0 0.045em #fffbee;
  transform: skewX(-9deg);
  white-space: nowrap;
}
h1 i {
  font-style: normal;
  color: #b35e0c;
}
.wordmark span {
  white-space: nowrap;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 1em;
  font-size: clamp(13px, 3cqw, 21px);
  letter-spacing: 0.48em;
  font-weight: bold;
  margin-top: 0.75em;
  color: #245e54;
}
.wordmark span:before,
.wordmark span:after {
  content: '';
  width: 16%;
  height: 1px;
  background: #4e9283;
}
.setup {
  border-radius: 26px;
  background: linear-gradient(125deg, #fffffbfa, #f7fffbf5);
  border: 1px solid #ffffffcc;
  box-shadow:
    0 22px 70px #124d4238,
    inset 0 1px #fff1;
  padding: clamp(20px, 2.6vw, 36px);
  display: grid;
  gap: 19px;
  min-width: 0;
}
.heading,
.line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.heading h2 {
  margin: 0;
  font-size: 23px;
}
.heading button,
.defaults,
.resume {
  font-size: 13px;
  color: var(--accent);
  gap: 6px;
  min-height: 30px;
}
.heading svg,
.segments svg,
.resume svg {
  width: 17px;
}
.picks,
.segments,
.values {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  gap: 9px;
}
.picks button {
  position: relative;
  flex-direction: column;
  border-radius: 15px;
  padding: 19px 0 14px;
  gap: 13px;
  font-weight: bold;
  border: 1px solid #d1e6df;
  background: #ffffffbd;
}
.picks i {
  display: grid;
  place-items: center;
  width: 43px;
  height: 43px;
  font: 900 17px Arial;
  color: #141617;
  border-radius: 50%;
  box-shadow:
    0 6px 8px #0007,
    inset -4px -6px 8px #0007,
    inset 1px 1px 1px #fff4;
  transform: rotate(-16deg);
  background:
    radial-gradient(ellipse at 30% 14%, #fffa, transparent 23%),
    radial-gradient(circle, #fdf9e7 37%, transparent 39%), #101312;
}
.picks button:nth-child(2) i {
  transform: rotate(13deg);
  background:
    radial-gradient(ellipse at 30% 14%, #fffd, transparent 25%),
    radial-gradient(circle, #fffff5 35%, transparent 38%),
    linear-gradient(#fff6df 17%, #ffc235 18% 82%, #fff6df 83%);
}
.picks button:nth-child(3) i {
  background:
    radial-gradient(ellipse at 30% 14%, #fffa, transparent 25%),
    radial-gradient(circle, #fffae8 36%, transparent 38%), #ed9521;
}
.picks button[aria-pressed='true'] {
  background: linear-gradient(#d5f6eb, #e5faf1);
  border-color: var(--accent);
  color: var(--accent);
}
.segments {
  background: #e3f0eb;
  border-radius: 12px;
  padding: 4px;
  gap: 3px;
}
.segments button {
  font-size: 13px;
  min-height: 34px;
  color: #3c645a;
  border-radius: 9px;
  gap: 5px;
  white-space: nowrap;
}
.segments button[aria-pressed='true'] {
  background: #116b5e;
  color: #fff6df;
  box-shadow: 0 2px 4px #0004;
}
.players button {
  min-height: 42px;
  font-size: 14px;
}
.line {
  font-size: 14px;
  color: #244e44;
  min-height: 32px;
}
.line .segments {
  width: 72%;
}
.values {
  margin-top: -12px;
}
.values label {
  display: grid;
  grid-template-columns: 1fr;
  gap: 7px;
  text-align: center;
  font-size: 13px;
  color: #3e635b;
  min-width: 0;
}
.values input {
  color: #0d5d53;
  text-align: center;
  font: 600 17px Arial;
  width: 100%;
  border: 1px solid #c0d9d1;
  border-radius: 9px;
  height: 38px;
  background: #fff;
  appearance: textfield;
  -moz-appearance: textfield;
}
.values input::-webkit-inner-spin-button {
  appearance: none;
}
.defaults svg {
  width: 14px;
}
.launch {
  height: 55px;
  gap: 13px;
  border-radius: 13px;
  font-weight: bold;
  font-size: 17px;
  letter-spacing: 2px;
  background: linear-gradient(116deg, #ffdc92, #ffb955);
  color: #452b0b;
  box-shadow: 0 4px 18px #0003;
}
.launch svg {
  stroke-width: 2.5;
}
.resume {
  color: #386058;
  margin-top: -8px;
}
.lobby button:hover {
  filter: brightness(0.96);
}
dialog {
  background: #fbfffc;
  --rule-text: #30544b;
  --rule-heading: #10473e;
  color: inherit;
  width: min(430px, 94vw);
  position: fixed;
  max-height: 88dvh;
}
dialog::backdrop {
  background: #0b393582;
}
@media (max-width: 1020px) {
  .layout {
    grid-template-columns: 1fr max(46%, 370px);
  }
  .setup {
    padding: 21px;
    gap: 13px;
  }
  .players button {
    font-size: 13px;
  }
}
@media (max-width: 760px) and (orientation: portrait), (max-width: 529px) {
  .lobby {
    padding: max(env(safe-area-inset-top), 15px) 14px max(16px, env(safe-area-inset-bottom));
    background: radial-gradient(ellipse at 35% 22%, #e6fff3, #a0e4d3 45%, #79c8b6 95%);
  }
  .layout {
    grid-template-columns: 1fr;
    gap: 0;
    max-width: 460px;
  }
  .hero {
    display: block;
    height: clamp(142px, 32dvh, 290px);
    text-align: center;
  }
  .wordmark {
    display: inline-block;
    transform: rotate(-4deg);
    margin-top: 5px;
  }
  h1 {
    font-size: min(14.8cqw, 7dvh);
  }
  .wordmark span {
    font-size: 12px;
    letter-spacing: 0.35em;
    margin-top: 6px;
  }
  .extended .hero {
    height: clamp(150px, 26dvh, 244px);
  }
  .extended h1 {
    font-size: min(12.5cqw, 5.6dvh);
  }
  @media (max-height: 770px) {
    .hero {
      height: 30dvh;
    }
    .wordmark span {
      display: none;
    }
    .extended .hero {
      height: clamp(74px, 13dvh, 100px);
      display: flex;
      justify-content: space-evenly;
    }
    .extended .rack-art {
      position: static;
      height: 90%;
      transform: none;
      width: 40%;
      margin: 0;
    }
    .extended h1 {
      font-size: 8.6cqw;
    }
    .extended .wordmark {
      margin: 0;
    }
    .extended .setup {
      gap: 9px;
      padding: 14px;
    }
  }
  .setup {
    z-index: 1;
    padding: 18px;
    gap: 13px;
    border-radius: 21px;
  }
  .picks button {
    padding: 12px 0;
    gap: 9px;
    font-size: 14px;
  }
  .picks i {
    width: 36px;
    height: 36px;
    font-size: 15px;
  }
  .heading h2 {
    font-size: 20px;
  }
  .launch {
    height: 48px;
  }
}
@media (max-width: 380px) {
  .setup {
    padding: 13px;
    gap: 10px;
  }
  .segments svg {
    display: none;
  }
  .segments button {
    font-size: 12px;
  }
}
@media (orientation: landscape) and (max-height: 560px) {
  .lobby {
    padding: 12px max(3vw, env(safe-area-inset-left));
  }
  .setup {
    gap: 9px;
    padding: 14px 20px;
    border-radius: 18px;
  }
  .picks button {
    padding: 9px 0;
    gap: 6px;
    font-size: 13px;
  }
  .picks i {
    width: 32px;
    height: 32px;
    font-size: 14px;
  }
  .hero {
    position: sticky;
    top: 6vh;
    align-self: start;
    margin-top: 3vh;
  }
  @media (max-width: 690px) {
    .wordmark span {
      display: none;
    }
    .layout {
      gap: 2%;
      grid-template-columns: 1fr 345px;
    }
  }
  @media (min-width: 530px) {
    .extended {
      grid-template-columns: 1fr;
      gap: 0;
      max-width: 890px;
    }
    .extended .hero {
      display: none;
    }
    .extended .setup {
      display: grid;
      grid-template-columns: 1fr 1fr;
      column-gap: 20px;
    }
    .extended .heading,
    .extended .picks,
    .extended .players,
    .extended .launch,
    .extended .resume {
      grid-column: 1;
    }
    .extended .line,
    .extended .values {
      grid-column: 2;
    }
    .extended .heading {
      grid-row: 1;
    }
    .extended .difficulty {
      grid-row: 1;
    }
    .extended .pockets {
      grid-row: 2;
    }
    .extended .count {
      grid-row: 3;
    }
    .extended .points {
      grid-row: 4;
    }
    .extended .picks {
      grid-row: 2/4;
    }
    .extended .players {
      grid-row: 4;
    }
    .extended .launch {
      grid-row: 5;
    }
    .extended .resume {
      grid-row: 6;
    }
    .extended .line {
      min-height: 28px;
    }
    .extended .picks button {
      padding: 6px 0;
      gap: 4px;
    }
    .extended .players button {
      min-height: 32px;
    }
    .extended .values {
      gap: 5px;
    }
    .extended .values {
      grid-row: 5/7;
      margin-top: 0;
      align-self: start;
    }
    .extended .segments button {
      min-height: 35px;
    }
    .extended .players button {
      font-size: 12px;
    }
    .extended .line {
      font-size: 13px;
    }
    @media (max-width: 745px) {
      .extended .setup {
        padding: 12px;
        column-gap: 12px;
      }
      .extended .segments svg {
        display: none;
      }
      .extended .segments button {
        font-size: 12px;
      }
      .extended .line {
        font-size: 12px;
      }
      .extended .picks {
        gap: 5px;
      }
      .extended .line .segments {
        width: 74%;
      }
    }
  }
  .launch {
    height: 42px;
  }
}
</style>
