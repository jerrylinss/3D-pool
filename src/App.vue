<script setup lang="ts">
import { computed } from 'vue'
import {
  Volume2,
  VolumeX,
  Settings,
  Maximize,
  Minimize,
  RotateCcw,
  ChevronDown,
  UserRound,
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
import { player as playerName } from './game'
import Lobby from './Lobby.vue'
import Rules from './Rules.vue'
import { DRAW_LENGTH } from './stroke'
import { useControls } from './play'
import { color } from './model'

const {
  store: s,
  game: g,
  c,
  pose,
  canvas,
  lobby,
  begin,
  reset,
  toggleStroke,
  spin,
  changeView,
  recenter,
  cancel,
} = useControls()
const canFullscreen = !!document.fullscreenEnabled
const label = computed(() =>
  g.mode === 'chase' ? g.chase.count + ' 球追分' : g.mode === 8 ? '中式八球' : '美式九球',
)
const player = (p: number) => (g.bot ? (p === 1 ? '电脑' : '我方') : playerName(p))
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
const pull = computed(() => Math.round((Math.max(0, c.back) / DRAW_LENGTH) * 100))
const meter = computed(() => (s.strokeMode === 'swing' && !c.delivering ? pull.value : c.power))
const disabled = computed(
  () => !!(g.computerTurn || g.moving || g.winner >= 0 || g.choice || g.hand),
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
  const turn = other ? 1 - g.turn : g.turn
  reset(g.mode, false, true)
  g.breaker = g.turn = turn
}
function accept(pass: boolean) {
  if (pass) g.turn = 1 - g.turn
  g.choice = ''
  g.message = ''
  g.hand = ''
}
const touchKeys = [
  ['单指拖动', '旋转瞄准'],
  ['双指捏合', '缩放瞄准或观察视角'],
  ['轻点「微调」', '切换精细瞄准'],
  ['轻点「运杆」', '锁定方向'],
  ['后拉再推回起点', '按距离和速度击球'],
  ['轻点「取消」', '返回瞄准'],
  ['拖动左下母球', '调整打点'],
  ['轻点「回正」', '重置视角和打点'],
  ['设置中调节', '球杆仰角'],
]
const keys = [
  ['左键上下左右拖动', '旋转瞄准镜头'],
  ['按住空格 / 点运杆', '锁定方向，进入运杆'],
  ['左键后拉再前推', '距离和速度决定力度'],
  ['松开空格 / Esc', '取消未击出的运杆'],
  ['按住右键上下拖动', '只调整俯仰'],
  ['Shift + 拖动', '精细瞄准'],
  ['右键单击 / C', '切换自由观察'],
  ['W A S D', '观察时移动，瞄准时调整视角'],
  ['滚轮', '缩放'],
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
    :setup="s.setup"
    :resume="s.started"
    @start="begin"
    @resume="s.home = false"
  />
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
        <strong>REAL <em>POOL</em></strong>
        <i></i>
        <button class="mode" title="主菜单" @click="lobby">
          {{ label }} <ChevronDown :size="15" />
        </button>
      </section>

      <section v-if="!g.practice" class="score glass">
        <template v-for="p in [0, 1]" :key="p">
          <div class="person" :class="{ active: g.turn === p, reverse: p }">
            <span class="avatar"
              ><Bot v-if="p && g.bot" :size="19" /><UserRound v-else :size="19" stroke-width="2.2"
            /></span>
            <span
              >{{ player(p)
              }}<small v-if="g.groups[p]">{{ g.groups[p] === 1 ? '全色' : '花色' }}</small></span
            >
            <b>{{ g.score[p] }}</b>
          </div>
          <span class="colon" v-if="p === 0">:</span>
        </template>
      </section>
      <section v-else class="score glass training"><Target :size="18" />自由练习</section>
      <nav>
        <button
          class="icon glass"
          :title="s.audio ? '静音' : '开启音效'"
          @click="s.audio = !s.audio"
        >
          <Volume2 v-if="s.audio" /><VolumeX v-else />
        </button>
        <button class="icon glass" title="重新开局" @click="menu('reset')"><RotateCcw /></button>
        <button v-if="canFullscreen" class="icon glass" title="全屏" @click="fullscreen">
          <Minimize v-if="s.full" /><Maximize v-else />
        </button>
        <button class="icon glass" title="游戏设置" @click="menu('settings')"><Settings /></button>
      </nav>
    </header>

    <div class="status" v-if="g.computerTurn && !g.moving">
      <div class="notice" v-if="g.message">{{ g.message }}</div>
      <div class="notice" role="status"><Bot :size="16" />电脑瞄准中 · {{ botLabel }}</div>
    </div>
    <div class="status" v-else-if="!g.moving && !g.choice && g.winner < 0">
      <div class="notice lock-notice" v-if="locked" role="status">
        <LockKeyhole :size="15" /> {{ c.delivering ? '出杆中' : '运杆中 · 方向已锁定' }}
      </div>
      <div class="notice" v-else-if="g.hand">
        {{ g.message }}　{{ g.hand === 'head' ? '点击开球线后方摆放母球' : '点击台面摆放自由球' }}
      </div>
      <div class="notice" v-else-if="c.view === 'orbit'">
        {{ s.touch ? '单指环视 · 双指缩放' : '自由观察　·　WASD 移动，拖动环视，右键返回' }}
      </div>
      <template v-else>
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
          <button v-if="g.opening" @click="g.hand = 'head'"><LocateFixed :size="14" />摆球</button>
        </div>
        <button class="notice" v-if="g.canPush" @click="g.push = !g.push">
          {{ g.push ? '取消推杆' : '选择推杆' }}
        </button>
      </template>
    </div>

    <div v-if="g.moving && c.swing === 'hit'" class="status feedback">
      <div class="notice">出杆力度 {{ c.power }}%</div>
    </div>
    <section class="views glass" v-if="!disabled" :inert="locked">
      <button title="瞄准视角" :class="{ on: c.view === 'aim' }" @click="changeView('aim')">
        <Focus />瞄准
      </button>
      <button title="自由观察" :class="{ on: c.view === 'orbit' }" @click="changeView('orbit')">
        <ScanEye />观察
      </button>
      <button title="俯视球桌" :class="{ on: c.view === 'top' }" @click="changeView('top')">
        <View />俯视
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
    <footer v-if="!disabled">
      <div class="english" :inert="locked">
        <button
          class="dial"
          aria-label="调整击球点"
          @pointerdown="spin"
          @pointermove="spin"
          @dblclick="c.spin = { x: 0, z: 0 }"
        >
          <span class="cueball"></span>
          <i
            v-if="raisedPoint"
            class="requested"
            :style="{ left: 50 + c.spin.x * 36 + '%', top: 50 - c.spin.z * 36 + '%' }"
          ></i>
          <i
            :style="{ left: 50 + contactSpin.x * 36 + '%', top: 50 - contactSpin.z * 36 + '%' }"
          ></i>
        </button>
        <div>
          <small>{{ raisedPoint ? '实际击球点' : '击球点' }}</small>
          <strong>{{ spinName }}</strong>
          <span v-if="pose?.adjusted" class="clearance" title="空心点为原选打点，红点为实际打点"
            >{{ pose.blocker ? '避让 ' + pose.blocker + ' 号' : '避库' }} ·
            {{ Math.round(pose.lift) }}°</span
          >
          <span v-else-if="Math.round(c.lift) !== 4">仰角 {{ Math.round(c.lift) }}°</span>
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
          ><span><Mouse />拖动环视</span><span>滚轮缩放</span></template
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
      <button v-else class="gold" @click="changeView('aim')"><Focus />返回瞄准</button>
    </footer>
    <div
      class="overlay"
      v-if="s.error || s.panel || g.winner >= 0 || (g.choice && !g.computerTurn)"
      @click.self="s.panel = ''"
    >
      <div class="dialog glass">
        <button class="close" v-if="s.panel" @click="s.panel = ''"><X /></button>
        <template v-if="s.error">{{ s.error }}<button @click="lobby">主菜单</button></template>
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
                  '向下拉杆，再推回起点击球。后拉越远、前推越快，力度越大。'
                : (s.touch ? '轻点「运杆」后，单指' : '按住空格后，左键') +
                  '下拉，松手击球。后拉距离和速度决定力度。'
            }}
          </p>
          <label
            >瞄准辅助<select v-model.number="c.guide">
              <option value="0">专业 · 无辅助</option>
              <option value="1">标准 · 短线</option>
              <option value="2">新手 · 长线</option>
            </select></label
          >
          <label v-if="g.mode !== 9"
            >中式袋口<select v-model="s.setup.wide" aria-label="中式袋口">
              <option :value="false">标准 · 85 mm</option>
              <option :value="true">宽袋 · 90 mm</option>
            </select></label
          >
          <p v-if="g.mode !== 9 && s.setup.wide !== g.wide" class="stroke-help">
            新袋口从下一局或重新开局起生效。
          </p>
          <label
            >画面精度<select v-model.number="c.quality">
              <option value="0">流畅</option>
              <option value="1">标准</option>
              <option value="2">高清</option>
            </select></label
          >
          <label
            >瞄准灵敏度<input type="range" min=".2" step=".1" max="2" v-model.number="s.sense"
          /></label>
          <label v-if="s.touch"
            >球杆仰角 {{ Math.round(c.lift) }}°<input
              type="range"
              min="3"
              max="18"
              step="1"
              v-model.number="c.lift"
          /></label>
          <label>碰撞音效<input type="checkbox" v-model="s.audio" /></label>
          <label
            >音效音量<input type="range" v-model.number="s.volume" min="0" max="1" step=".05"
          /></label>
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
            ><span>{{ txt }}</span
            ><b>{{ key }}</b></label
          >
        </template>
        <template v-else-if="s.panel === 'reset'">
          <h2>重新开局</h2>
          <p>重置当前球局和比分，重新摆球。</p>
          <button class="gold" @click="reset()">确认重新开局</button>
        </template>
        <template v-else-if="g.winner >= 0">
          <h2>{{ g.practice ? '练习完成' : player(g.winner) + '获胜' }}</h2>
          <p>{{ g.message }}</p>
          <p v-if="!g.practice">
            累计{{ g.mode === 'chase' ? '积分' : '比分' }}　{{ g.score[0] }} ∶ {{ g.score[1] }}
          </p>
          <button class="gold" @click="reset(g.mode, g.practice, true)">下一局</button>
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
          <p>{{ player(g.turn) }} 选择下一步</p>
          <button v-if="!g.shot.pots.includes(0)" @click="accept(false)">接受当前球形</button>
          <template v-if="g.choice === 'break'">
            <button @click="g.choice = ''">线后自由球</button>
            <button @click="restart(false)">由我重新开球</button>
            <button @click="restart(true)">由对手重新开球</button>
          </template>
          <button v-else @click="accept(true)">交给对手击球</button>
          <button @click="lobby"><Home />主菜单</button>
        </template>
      </div>
    </div>
  </main>
</template>
