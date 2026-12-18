<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  SlidersHorizontal,
  Volume2,
  VolumeX,
  Settings,
  Maximize,
  Minimize,
  RotateCcw,
  ChevronDown,
  Bot,
  Home,
  ScanEye,
  Mouse,
  View,
  Target,
  MoveHorizontal,
  LockKeyhole,
  MoveVertical,
  X,
  Focus,
  BookOpen,
  Play,
  LocateFixed,
} from 'lucide-vue-next'
import { player as playerName, type Setup } from './game'
import SpinDial from './SpinDial.vue'
import PlacementWheel from './PlacementWheel.vue'
import Lobby from './Lobby.vue'
import RoomPanel from './RoomPanel.vue'
import QuickChat from './QuickChat.vue'
import { hasRooms } from './online'
import { guides, seriesOver, defaultRules } from '../shared/room'
import Rules from './Rules.vue'
import PracticePanel from './PracticePanel.vue'
import StrokeSettings from './StrokeSettings.vue'
import { useControls } from './play'
import { color } from './model'
import { DEFAULT_LIFT, MAX_MANUAL_LIFT } from './cue'

const {
  store: s,
  room,
  game: g,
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
} = useControls()
const { net } = room
function friends(setup: Setup) {
  net.draft = { ...defaultRules, mode: setup.mode, chase: { ...setup.chase } }
  net.open = true
}
const ended = computed(() => net.state && seriesOver(net.state))
const seconds = ref(0)
watch([() => net.state, () => net.paused], ([state, paused], _, cleanup) => {
  if (!state?.remaining) {
    seconds.value = 0
    return
  }
  const update = () =>
    (seconds.value = Math.max(
      0,
      Math.ceil((state.remaining - (paused ? 0 : performance.now() - net.receivedAt)) / 1000),
    ))
  update()
  if (!paused) {
    const interval = setInterval(update, 100)
    cleanup(() => clearInterval(interval))
  }
})
const canFullscreen = !!document.fullscreenEnabled
const label = computed(() =>
  g.mode === 'chase' ? g.chase.count + ' 球追分' : g.mode === 8 ? '中式八球' : '美式九球',
)
const player = (p: number) =>
  net.active
    ? net.ticket?.seat === p
      ? '我方'
      : '好友'
    : g.bot
      ? p === 1
        ? '电脑'
        : '我方'
      : playerName(p)
const botLabel = computed(() => (g.bot === 'easy' ? '简单' : g.bot === 'hard' ? '困难' : '标准'))
const contactSpin = computed(() => pose.value?.spin ?? c.spin)
const raisedPoint = computed(
  () => Math.hypot(contactSpin.value.x - c.spin.x, contactSpin.value.z - c.spin.z) > 0.02,
)
const spinName = computed(
  () =>
    (Math.abs(contactSpin.value.x) > 0.14 ? (contactSpin.value.x > 0 ? '右塞' : '左塞') : '') +
      (Math.abs(contactSpin.value.z) > 0.14 ? (contactSpin.value.z > 0 ? '高杆' : '低杆') : '') ||
    '中杆',
)
const locked = computed(() => c.locked || c.delivering)
const pull = computed(() => Math.round((Math.max(0, c.back) / drawLength.value) * 100))
const meter = computed(() => (s.strokeMode === 'swing' && !c.delivering ? pull.value : c.power))
const disabled = computed(
  () => !!(net.waiting || g.computerTurn || g.moving || g.winner >= 0 || g.choice || g.hand),
)
function menu(name: string) {
  cancel()
  s.panel = s.panel === name ? '' : name
}
async function fullscreen() {
  if (document.fullscreenElement) await document.exitFullscreen()
  else await document.documentElement.requestFullscreen()
}
function restart(other: boolean) {
  if (net.active) return room.send({ type: other ? 'passBreak' : 'rebreak' })
  const turn = other ? 1 - g.turn : g.turn
  reset(g.mode, false, true)
  g.breaker = g.turn = turn
}
function accept(pass: boolean) {
  if (net.active) return room.send({ type: pass ? 'pass' : 'accept' })
  if (pass) g.turn = 1 - g.turn
  g.choice = ''
  g.message = ''
  g.hand = ''
}
const touchKeys = [
  ['单指拖动', '旋转瞄准'],
  ['双指捏合', '缩放瞄准或观察视角'],
  ['双指同向拖动', '观察时平移'],
  ['轻点「微调」', '精细瞄准，击球后关闭'],
  ['拖动选位，轮盘微调后确认', '摆放自由球'],
  ['轻点「运杆」', '锁定方向'],
  ['后拉再推回起点', '按距离和速度击球'],
  ['轻点「取消」', '返回瞄准'],
  ['按住左下母球拖动', '直接调打点'],
  ['轻点左下母球', '放大精调打点和仰角'],
  ['轻点「回正」', '重置视角和打点'],
  ['点「辅助」', '切换瞄准线'],
]
const keys = [
  ['拖动选位，再点「确认摆放」', '摆放自由球'],
  ['左键上下左右拖动', '旋转瞄准镜头'],
  ['按住空格 / 点运杆', '锁定方向，进入运杆'],
  ['左键后拉再前推', '距离和速度决定力度'],
  ['松开空格 / Esc', '取消未击出的运杆'],
  ['按住右键上下拖动', '瞄准时只调俯仰'],
  ['右键拖动 / 方向键', '观察时平移'],
  ['Shift + 拖动', '精细瞄准'],
  ['右键单击 / C', '切换自由观察'],
  ['W A S D', '观察时移动，瞄准时调整视角'],
  ['滚轮', '缩放'],
  ['F', '返回瞄准'],
  ['G', '切换辅助线'],
  ['V', '切换俯视'],
  ['Ctrl + 拖动', '调整击球点'],
  ['Q / E', '调整球杆仰角'],
  ['R', '回正球杆'],
  ['Esc', '暂停或返回'],
]
</script>

<template>
  <Lobby
    v-if="s.home"
    :inert="net.open"
    :setup="s.setup"
    :resume="s.started"
    @start="begin"
    @friends="friends"
    @resume="s.home = false"
  />
  <RoomPanel v-if="hasRooms && net.open" :room="room" />
  <main
    v-show="!s.home"
    @contextmenu.prevent
    :class="{ overhead: c.view === 'top' || !!g.hand, touch: s.touch, placing: !!g.hand }"
  >
    <canvas
      ref="canvas"
      :class="{ place: g.hand, drawing: c.locked }"
      aria-label="三维台球桌"
    ></canvas>
    <div class="shade"></div>
    <header>
      <section class="brand">
        <svg viewBox="0 0 48 44" width="43" fill="none" aria-hidden="true">
          <path
            d="M20.6 5Q24 0 27.4 5L45 35Q47 40 41 40H7Q1 40 3 35Z"
            stroke="currentColor"
            stroke-width="3.2"
          />
          <g fill="currentColor">
            <circle cx="24" cy="14" r="4" />
            <circle cx="19" cy="22.5" r="4" />
            <circle cx="29" cy="22.5" r="4" />
            <circle cx="14" cy="31" r="4" />
            <circle cx="24" cy="31" r="4" />
            <circle cx="34" cy="31" r="4" />
          </g>
        </svg>
        <strong>菜鸟<em>桌球</em></strong>
        <i></i>
        <button class="mode" title="主菜单" @click="lobby">
          {{ label }} <ChevronDown :size="15" />
        </button>
      </section>

      <section v-if="!g.practice" class="score glass">
        <div v-if="net.active && net.state" class="match-info">
          <span>{{ g.mode === 'chase' ? '积分' : '大局比分' }}</span>
          <span
            >第 {{ net.state.round
            }}{{ net.state.rules.rounds ? ' / ' + net.state.rules.rounds : '' }} 局</span
          >
          <strong
            v-if="net.state.rules.seconds && !g.moving && g.winner < 0"
            role="timer"
            :class="{ urgent: seconds <= 5 }"
            >{{ seconds }} 秒</strong
          >
        </div>
        <template v-for="p in [0, 1]" :key="p">
          <div class="person" :class="{ active: g.turn === p, reverse: p }">
            <span
              >{{ player(p)
              }}<small v-if="g.groups[p]">{{ g.groups[p] === 1 ? '全色' : '花色' }}</small></span
            >
            <b>{{ g.score[p] }}</b>
          </div>
          <span class="colon" v-if="p === 0">:</span>
        </template>
      </section>
      <button
        v-else
        class="score glass training"
        :aria-expanded="liveTuning"
        title="练习调校"
        :disabled="!!g.hand"
        @click="liveTuning = !liveTuning"
      >
        <SlidersHorizontal :size="16" />{{ g.testing ? '单球试杆' : '自由练习' }} · 调校
      </button>
      <nav>
        <button
          class="icon glass"
          :title="s.audio ? '静音' : '开启音效'"
          @click="s.audio = !s.audio"
        >
          <Volume2 v-if="s.audio" /><VolumeX v-else />
        </button>
        <button v-if="!net.active" class="icon glass" title="重新开局" @click="menu('reset')">
          <RotateCcw />
        </button>
        <QuickChat v-else-if="g.winner < 0 && !s.panel && !g.choice" :room="room" />
        <button v-if="canFullscreen" class="icon glass" title="全屏" @click="fullscreen">
          <Minimize v-if="s.full" /><Maximize v-else />
        </button>
        <button class="icon glass" title="游戏设置" @click="menu('settings')"><Settings /></button>
      </nav>
    </header>

    <PracticePanel
      v-if="g.practice && liveTuning && !g.hand && !s.home && !s.panel && g.winner < 0"
      :previous="previousShot"
      @trial="trial"
      @close="liveTuning = false"
    />
    <div class="status" v-if="net.active && !g.moving && net.waiting && g.winner < 0">
      <div v-if="g.message" class="notice">{{ g.message }}</div>
      <div class="notice" role="status">
        {{
          !net.connected
            ? '正在重连…'
            : net.paused
              ? '等待好友重连'
              : net.pending
                ? '同步中…'
                : g.choice
                  ? '好友选择中'
                  : g.hand
                    ? '好友摆球中'
                    : net.remote?.locked
                      ? '好友运杆中'
                      : g.push
                        ? '好友选择推杆'
                        : '好友瞄准中'
        }}
        · {{ guides[c.guide] }}
      </div>
      <div v-if="net.remote && !net.paused && !g.hand && !g.choice && pose" class="notice peer-cue">
        <span aria-hidden="true"
          ><i :style="{ left: 50 + contactSpin.x * 36 + '%', top: 50 - contactSpin.z * 36 + '%' }"
        /></span>
        {{ spinName }} · {{ Math.round(pose.lift) }}°
        <b v-if="net.remote.locked">后拉 {{ Math.max(0, Math.round(net.remote.back * 100)) }} cm</b>
      </div>
    </div>
    <div class="status" v-else-if="g.computerTurn && !g.moving">
      <div class="notice" v-if="g.message">{{ g.message }}</div>
      <div class="notice" role="status"><Bot :size="16" />电脑瞄准中 · {{ botLabel }}</div>
    </div>
    <div class="status" v-else-if="!g.moving && !g.choice && g.winner < 0">
      <div class="notice lock-notice" v-if="locked" role="status">
        <LockKeyhole :size="15" /> {{ c.delivering ? '出杆中' : '运杆中 · 方向已锁定' }}
      </div>
      <div class="notice" v-else-if="g.hand" role="status">
        <template v-if="placementError"
          >位置不可用，请避开其他球和库边{{ g.hand === 'head' ? '，选在开球线后' : '' }}</template
        >
        <template v-else-if="c.placement">{{
          s.touch && !placing ? '点按 1 mm · 长按移动' : '拖动调整位置，松开后确认摆放'
        }}</template>
        <template v-else
          >{{ g.message }}　{{
            g.hand === 'head' ? '在开球线后拖动选位' : '拖动选择自由球位置'
          }}</template
        >
      </div>
      <div class="notice" v-else-if="c.view === 'orbit'">
        {{ s.touch ? '单指环视 · 双指平移或缩放' : '自由观察　·　右键拖动平移，单击返回' }}
      </div>
      <template v-else>
        <div class="notice" v-if="net.active && !g.opening && !g.message">轮到你击球</div>
        <div class="notice" v-if="g.message">{{ g.message }}</div>
        <div class="notice" v-if="g.fouls[g.turn] === 2">
          {{ g.mode === 'chase' ? '本局累计两次犯规，再犯判负' : '已连续两次犯规，再次犯规将判负' }}
        </div>
        <div class="notice" v-if="g.opening || (g.rotation && !g.practice) || g.groups[g.turn]">
          <i></i>{{ g.opening ? '开球' : g.rotation ? '首碰目标' : '剩余目标' }}
          <template v-if="!g.opening"
            ><b class="tiny" v-for="n in g.legal()" :key="n" :style="{ background: color(n) }">{{
              n
            }}</b></template
          >
          <button
            v-if="g.opening"
            @click="net.active ? room.send({ type: 'head' }) : (g.hand = 'head')"
          >
            <LocateFixed :size="14" />摆球
          </button>
        </div>
        <button
          class="notice"
          v-if="g.canPush"
          @click="net.active ? room.send({ type: 'togglePush' }) : (g.push = !g.push)"
        >
          {{ g.push ? '取消推杆' : '选择推杆' }}
        </button>
      </template>
    </div>

    <section
      v-if="g.hand && !net.waiting && !g.choice && !g.computerTurn && !g.moving && !s.panel"
      class="placement-actions glass"
      aria-label="摆放母球"
    >
      <button class="gold" :disabled="placing || !c.placement" @click="confirmPlacement">
        确认摆放
      </button>
      <button :disabled="placing || !c.placement" @click="clearPlacement">重选</button>
    </section>
    <PlacementWheel
      v-if="s.touch && g.hand && !net.waiting && c.placement && !placing && !s.home && !s.panel"
      @move="nudgePlacement"
    />
    <div v-if="g.moving && c.swing === 'hit'" class="status feedback">
      <div class="notice">出杆力度 {{ c.power }}%</div>
    </div>
    <section class="views glass" v-if="!disabled" :inert="locked">
      <button
        title="瞄准视角"
        aria-keyshortcuts="F"
        :class="{ on: c.view === 'aim' }"
        @click="changeView('aim')"
      >
        <Focus /><span>瞄准 <kbd v-if="!s.touch">F</kbd></span>
      </button>
      <button
        title="自由观察"
        aria-keyshortcuts="C"
        :class="{ on: c.view === 'orbit' }"
        @click="changeView('orbit')"
      >
        <ScanEye /><span>观察 <kbd v-if="!s.touch">C</kbd></span>
      </button>
      <button
        title="俯视球桌"
        aria-keyshortcuts="V"
        :class="{ on: c.view === 'top' }"
        @click="changeView('top')"
      >
        <View /><span>俯视 <kbd v-if="!s.touch">V</kbd></span>
      </button>
    </section>

    <div v-if="s.touch && !disabled && !locked && c.view === 'aim'" class="touch-tools glass">
      <button @click="s.precise = !s.precise" :aria-pressed="s.precise" :class="{ on: s.precise }">
        <Target />微调
      </button>
      <button @click="recenter"><LocateFixed />回正</button>
    </div>
    <p v-if="s.touch && !disabled && c.view !== 'orbit'" class="gesture-hint">
      {{
        locked
          ? s.strokeMode === 'release'
            ? '下拉后松手击球'
            : c.swing === 'armed'
              ? '向前推回起点击球'
              : '向下拉杆，再向前推'
          : c.view === 'top'
            ? '拖动瞄准 · 点运杆击球'
            : s.precise
              ? '微调开启 · 小幅转向'
              : '滑动瞄准 · 双指缩放'
      }}
    </p>
    <button
      class="guide-switch glass"
      :disabled="net.active"
      aria-keyshortcuts="G"
      v-if="!disabled && !locked && c.view !== 'orbit'"
      @click="cycleGuide"
    >
      <Target :size="16" />辅助 · {{ ['关闭', '短线', '长线'][c.guide] }}
      <LockKeyhole v-if="net.active" :size="14" />
      <kbd v-else-if="!s.touch">G</kbd>
    </button>
    <footer v-if="!disabled">
      <div class="english" :inert="c.delivering">
        <SpinDial
          compact
          aria-label="调整击球点"
          aria-haspopup="dialog"
          :requested="c.spin"
          :actual="contactSpin"
          :adjusted="raisedPoint"
          @pick="c.spin = $event"
          @expand="editSpin"
        />
        <div>
          <small>{{ raisedPoint ? '实际击球点' : '击球点' }}</small>
          <strong>{{ spinName }}</strong>
          <span
            v-if="pose?.adjusted && (raisedPoint || pose.blocker || pose.lift > 5)"
            class="clearance"
            title="空心点为原选打点，红点为实际打点"
            >{{ pose.blocker ? '避让 ' + pose.blocker + ' 号' : '避库' }} ·
            {{ Math.round(pose.lift) }}°</span
          >
          <span v-else-if="Math.round(c.lift) !== DEFAULT_LIFT"
            >仰角 {{ Math.round(c.lift) }}°</span
          >
        </div>
      </div>
      <div class="tips">
        <template v-if="locked">
          <span class="locked"
            ><MoveVertical />{{
              c.delivering
                ? '出杆中'
                : s.strokeMode === 'release'
                  ? '左键下拉，松手击球'
                  : c.swing === 'armed'
                    ? '向前推回起点，越快越重'
                    : '左键后拉，再前推击球'
            }}</span
          >
          <span v-if="!c.delivering">Esc 取消</span>
        </template>
        <template v-else-if="c.view === 'orbit'"
          ><span><Mouse />左键环视</span><span>滚轮缩放</span><span>方向键平移</span></template
        >
        <template v-else>
          <span><MoveHorizontal />{{ c.view === 'aim' ? '拖动旋转' : '拖动瞄准' }}</span>
          <span class="space-tip">按住 <kbd>空格</kbd> 运杆</span>
        </template>
        <button title="操作说明" @click="menu('help')">?</button>
      </div>
      <section class="shot glass" :class="{ armed: locked }" v-if="c.view !== 'orbit'">
        <div class="power">
          <label
            >{{ s.strokeMode === 'swing' ? '拉杆距离' : '击球力度' }}
            <b>{{ meter }}<small>%</small></b>
          </label>
          <div
            class="meter"
            role="meter"
            :aria-label="s.strokeMode === 'swing' ? '拉杆距离' : '击球力度'"
            :aria-valuenow="meter"
            aria-valuemin="0"
            aria-valuemax="100"
          >
            <div :style="{ width: meter + '%' }"></div>
          </div>
        </div>
        <button
          class="gold"
          @click="toggleStroke"
          :disabled="c.delivering"
          :aria-pressed="c.locked"
          aria-keyshortcuts="Space"
          :title="s.touch ? '轻点切换运杆' : '按住空格或点击切换运杆'"
        >
          <LockKeyhole v-if="locked" /><MoveVertical v-else />
          {{ c.delivering ? '出杆' : c.locked ? '取消' : '运杆' }}
        </button>
      </section>
      <button v-else class="gold" @click="changeView('aim')">
        <Focus />返回瞄准 <kbd v-if="!s.touch">F</kbd>
      </button>
    </footer>
    <div
      class="overlay"
      v-if="s.error || s.panel || g.winner >= 0 || (g.choice && !g.computerTurn && !net.waiting)"
      @click.self="s.panel = ''"
    >
      <section
        v-if="s.panel === 'spin'"
        class="spin-panel glass"
        role="dialog"
        aria-modal="true"
        aria-label="选择击球点"
      >
        <h2>击球点 · {{ spinName }}</h2>
        <SpinDial
          aria-label="点选或拖动击球点"
          :requested="c.spin"
          :actual="contactSpin"
          :adjusted="raisedPoint"
          @pick="c.spin = $event"
          @dblclick="c.spin = { x: 0, z: 0 }"
        />
        <p v-if="raisedPoint">空心圈为原选位置，红点为避让后的打点</p>
        <p v-else-if="pose?.adjusted">
          {{ pose.blocker ? '避让 ' + pose.blocker + ' 号' : '自动避库' }}，实际仰角
          {{ Math.round(pose.lift) }}°，打点不变
        </p>
        <p v-else-if="c.lift >= 45">扎杆时左右偏移打点可打出弧线</p>
        <p v-else>在母球上点选或拖动红点</p>
        <label class="lift">
          仰角 {{ Math.round(c.lift) }}°
          <input
            aria-label="球杆仰角"
            type="range"
            :min="DEFAULT_LIFT"
            :max="MAX_MANUAL_LIFT"
            step="1"
            v-model.number="c.lift"
          />
          <kbd v-if="!s.touch">Q / E</kbd>
        </label>
        <div>
          <button @click="c.spin = { x: 0, z: 0 }"><RotateCcw :size="16" />回中</button>
          <button class="gold" @click="s.panel = ''">完成</button>
        </div>
      </section>
      <div v-else class="dialog glass">
        <button class="close" v-if="s.panel" @click="s.panel = ''"><X /></button>
        <template v-if="s.error">{{ s.error }}<button @click="lobby">主菜单</button></template>
        <StrokeSettings v-else-if="s.panel === 'tuning'" />
        <template v-else-if="s.panel === 'settings'">
          <h2>游戏设置</h2>
          <label
            >{{ s.touch ? '触控出杆方式' : '鼠标出杆方式'
            }}<select
              v-model="s.strokeMode"
              :aria-label="s.touch ? '触控出杆方式' : '鼠标出杆方式'"
            >
              <option value="swing">前推出杆</option>
              <option value="release">松手出杆</option>
            </select></label
          >
          <p class="stroke-help">
            {{
              s.strokeMode === 'swing'
                ? (s.touch ? '轻点「运杆」后，单指' : '按住空格后，按住左键') +
                  '向下拉杆，再推回起点击球。后拉距离、前推速度和用时共同决定力度。'
                : (s.touch ? '轻点「运杆」后，单指' : '按住空格后，左键') +
                  '下拉，松手击球。后拉距离、速度和用时共同决定力度。'
            }}
          </p>
          <button @click="menu('tuning')"><MoveVertical />运杆调校</button>
          <label
            >上下滑动方向<select v-model="s.oldVertical" aria-label="上下滑动方向">
              <option :value="false">默认 · 上滑压低瞄准</option>
              <option :value="true">旧版 · 上滑抬高瞄准</option>
            </select></label
          >
          <label
            >画面精度<select v-model.number="c.quality" aria-label="画面精度">
              <option value="0">流畅</option>
              <option value="1">标准</option>
              <option value="2">高清</option>
            </select></label
          >
          <label
            >瞄准灵敏度<input type="range" min=".2" step=".1" max="2" v-model.number="s.sense"
          /></label>
          <label>碰撞音效<input type="checkbox" v-model="s.audio" /></label>
          <label
            >音效音量<input type="range" v-model.number="s.volume" min="0" max="1" step=".05"
          /></label>
          <details class="credits">
            <summary>台球录音 · KVV Audio</summary>
            <p>录音已剪辑、混为单声道并调整音量。部分回放使用变速和滤波。</p>
            <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener"
              >CC BY 4.0</a
            >
            <a
              v-for="[id, name] in [
                [851086, 'Billiard Ball Cue Hit 01'],
                [851087, 'Billiard Ball Impact 01'],
                [851090, 'Dropping Ball In Pocket 01'],
                [851089, 'Dropping Ball In Full Pocket 01'],
              ]"
              :key="id"
              :href="'https://freesound.org/people/KVV_Audio/sounds/' + id + '/'"
              target="_blank"
              rel="noopener"
              >{{ name }}</a
            >
          </details>
          <button @click="menu('rules')"><BookOpen />玩法说明</button>
          <button @click="menu('help')"><BookOpen />操作说明</button>
          <button @click="lobby"><Home />主菜单</button>
          <button class="gold" @click="s.panel = ''"><Play />继续游戏</button>
        </template>
        <Rules
          v-else-if="s.panel === 'rules'"
          :mode="g.mode"
          :chase="g.chase"
          :practice="g.practice"
        />
        <template v-else-if="s.panel === 'help'">
          <h2>操作说明</h2>
          <label v-for="[key, txt] in s.touch ? touchKeys : keys" :key="key"
            ><span>{{
              net.active && (key === 'G' || key === '点「辅助」') ? '本房辅助已锁定' : txt
            }}</span
            ><b>{{ key }}</b></label
          >
        </template>
        <template v-else-if="s.panel === 'leave'">
          <h2>结束好友对战？</h2>
          <p>退出会关闭双方的房间。临时断网可留在本页等待恢复。</p>
          <button class="gold" @click="s.panel = ''">留在房间</button>
          <button @click="room.leave">退出并结束房间</button>
        </template>
        <template v-else-if="s.panel === 'reset'">
          <h2>重新开局</h2>
          <p>重置当前球局和比分，重新摆球。</p>
          <button class="gold" @click="reset()">确认重新开局</button>
        </template>
        <template v-else-if="g.winner >= 0">
          <h2 v-if="ended">
            {{
              g.score[0] === g.score[1]
                ? '本场平局'
                : player(g.score[0] > g.score[1] ? 0 : 1) + '赢得本场'
            }}
          </h2>
          <h2 v-else>{{ g.practice ? '练习完成' : player(g.winner) + '获胜' }}</h2>
          <p v-if="ended">第 {{ net.state?.round }} 局 · {{ player(g.winner) }}获胜</p>
          <p>{{ g.message }}</p>
          <p v-if="!g.practice">
            {{ g.mode === 'chase' ? '累计积分' : net.active ? '大局比分' : '累计比分' }}　{{
              player(0)
            }}
            {{ g.score[0] }} ∶ {{ g.score[1] }} {{ player(1) }}
          </p>
          <button
            class="gold"
            v-if="net.active && !ended"
            :disabled="net.paused || net.pending || net.state?.ready[net.ticket!.seat]"
            @click="room.ready"
          >
            {{
              net.paused
                ? '等待重连'
                : net.state?.ready[net.ticket!.seat]
                  ? '等待好友确认'
                  : '准备下一局'
            }}
          </button>
          <button v-else-if="!net.active" class="gold" @click="reset(g.mode, g.practice, true)">
            下一局
          </button>
          <button @click="lobby"><Home />主菜单</button>
        </template>
        <template v-else-if="g.choice">
          <h2>
            {{
              g.choice === 'push'
                ? '推杆结束'
                : g.choice === 'break'
                  ? '开球犯规'
                  : '开球未满足三球过线'
            }}
          </h2>
          <p>
            {{ player(g.turn) }} 选择下一步
            <strong v-if="net.state?.rules.seconds">· 剩余 {{ seconds }} 秒</strong>
          </p>
          <button v-if="!g.shot.pots.includes(0)" @click="accept(false)">接受当前球形</button>
          <template v-if="g.choice === 'break'">
            <button @click="net.active ? room.send({ type: 'free' }) : (g.choice = '')">
              线后自由球
            </button>
            <button @click="restart(false)">由我重新开球</button>
            <button @click="restart(true)">由对手重新开球</button>
          </template>
          <button v-else @click="accept(true)">交给对手击球</button>
          <button @click="lobby"><Home />主菜单</button>
        </template>
      </div>
    </div>
    <button
      v-if="net.active && net.error"
      role="alert"
      class="room-error glass"
      @click="net.error = ''"
    >
      {{ net.error }} ×
    </button>
  </main>
</template>
