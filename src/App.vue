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
  Check,
  ScanEye,
  Mouse,
  View,
  Target,
  MoveHorizontal,
  LockKeyhole,
  ArrowUpRight,
  X,
  Focus,
  BookOpen,
  Play,
  LocateFixed,
} from 'lucide-vue-next'
import { player } from './game'
import { useControls } from './play'
import { color, type Mode } from './model'

const { store: s, game: g, c, canvas, reset, shoot, spin, changeView, cancel } = useControls()
const label = (m: Mode) => (m === 8 ? '中式八球' : '美式九球')
const spinName = computed(
  () =>
    (Math.abs(c.spin.x) > 0.14 ? (c.spin.x > 0 ? '右塞' : '左塞') : '') +
      (Math.abs(c.spin.z) > 0.14 ? (c.spin.z > 0 ? '高杆' : '低杆') : '') || '中杆',
)
const disabled = computed(() => !!(g.moving || g.winner >= 0 || g.choice || g.hand))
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
const keys = [
  ['左右拖动', '瞄准方向'],
  ['向下拖动，松开击球', '松手出杆'],
  ['后拉再前推，越快越重', '前推出杆'],
  ['按住右键上下拖动', '调整瞄准俯仰'],
  ['空格', '按住蓄力，松开击球'],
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
  <main @contextmenu.prevent :class="{ overhead: c.view === 'top' || !!g.hand }">
    <canvas
      ref="canvas"
      :class="{ place: g.hand, drawing: c.dragging }"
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
        <button class="mode" @click="menu('mode')">
          {{ label(g.mode) }} <ChevronDown :size="15" />
        </button>
      </section>

      <section v-if="!g.practice" class="score glass">
        <template v-for="p in [0, 1]" :key="p">
          <div class="person" :class="{ active: g.turn === p, reverse: p }">
            <span class="avatar"><UserRound :size="19" stroke-width="2.2" /></span>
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
        <button class="icon glass" title="全屏" @click="fullscreen">
          <Minimize v-if="s.full" /><Maximize v-else />
        </button>
        <button class="icon glass" title="游戏设置" @click="menu('settings')"><Settings /></button>
      </nav>
      <section v-if="s.panel === 'mode'" class="modes glass">
        <template v-for="m in [8, 9] as const" :key="m">
          <button v-for="practice in [false, true]" :key="+practice" @click="reset(m, practice)">
            <b class="tiny" :style="{ background: color(m) }">{{ m }}</b
            >{{ label(m) }} <small>{{ practice ? '自由练习' : '双人对战' }}</small>
            <Check v-if="m === g.mode && practice === g.practice" :size="16" />
          </button>
        </template>
      </section>
    </header>

    <div class="status" v-if="!g.moving && !g.choice && g.winner < 0">
      <div class="notice" v-if="g.hand">
        {{ g.message }}　{{ g.hand === 'head' ? '点击开球线后方摆放母球' : '点击台面摆放自由球' }}
      </div>
      <div class="notice" v-else-if="c.view === 'orbit'">
        自由观察　·　WASD 移动，拖动环视，右键返回
      </div>
      <template v-else>
        <div class="notice" v-if="g.message">{{ g.message }}</div>
        <div class="notice" v-if="g.fouls[g.turn] === 2">已连续两次犯规，再次犯规将判负</div>
        <div class="notice" v-if="g.opening || (g.mode === 9 && !g.practice) || g.groups[g.turn]">
          <i></i>{{ g.opening ? '开球' : g.mode === 9 ? '首碰目标' : '剩余目标' }}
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
    <section class="views glass" v-if="!disabled">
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

    <footer v-if="!disabled">
      <div class="english">
        <button
          class="dial"
          aria-label="调整击球点"
          @pointerdown="spin"
          @pointermove="spin"
          @dblclick="c.spin = { x: 0, z: 0 }"
        >
          <span class="cueball"></span>
          <i :style="{ left: 50 + c.spin.x * 36 + '%', top: 50 - c.spin.z * 36 + '%' }"></i>
        </button>
        <div>
          <small>击球点</small><strong>{{ spinName }}</strong
          ><span v-if="Math.round(c.lift) !== 4">仰角 {{ Math.round(c.lift) }}°</span>
        </div>
      </div>
      <div class="tips">
        <template v-if="c.dragging">
          <span class="locked"><LockKeyhole />方向已锁定</span>
          <span>{{
            c.swing === 'armed'
              ? '前推击球，松手取消'
              : c.swing === 'draw'
                ? '继续向后拉杆'
                : '松开击球'
          }}</span>
        </template>
        <template v-else-if="c.view === 'orbit'"
          ><span><Mouse />拖动环视</span><span>滚轮缩放</span></template
        >
        <template v-else>
          <span><MoveHorizontal />拖动瞄准</span>
          <span v-if="c.view === 'aim'"><Mouse />右键拖动调俯仰</span>
          <span>{{ s.strokeMode === 'swing' ? '后拉再前推' : '下拉松手击球' }}</span>
        </template>
        <button title="操作说明" @click="menu('help')">?</button>
      </div>
      <section class="shot glass" v-if="c.view !== 'orbit'">
        <div class="power">
          <label for="power"
            >{{ c.swing !== 'idle' ? '出杆力度' : '击球力度' }}
            <b>{{ c.power }}<small>%</small></b></label
          >
          <div class="meter">
            <div :style="{ width: c.power + '%' }"></div>
            <input
              id="power"
              type="range"
              min="1"
              max="100"
              v-model.number="c.power"
              aria-label="击球力度"
            />
          </div>
        </div>
        <button class="gold" @click="shoot" :disabled="c.power === 0"><ArrowUpRight />击球</button>
      </section>
      <button v-else class="gold" @click="changeView('aim')"><Focus />返回瞄准</button>
    </footer>
    <div
      class="overlay"
      v-if="s.error || (s.panel && s.panel !== 'mode') || g.winner >= 0 || g.choice"
      @click.self="s.panel = ''"
    >
      <div class="dialog glass">
        <button class="close" v-if="s.panel" @click="s.panel = ''"><X /></button>
        <template v-if="s.error">{{ s.error }}</template>
        <template v-else-if="s.panel === 'settings'">
          <h2>游戏设置</h2>
          <label
            >鼠标出杆方式<select v-model="s.strokeMode" aria-label="鼠标出杆方式">
              <option value="release">松手出杆</option>
              <option value="swing">前推出杆</option>
            </select></label
          >
          <p class="stroke-help">
            {{
              s.strokeMode === 'swing'
                ? '按住左键向下拉杆，再推回按下的位置击球。前推越快，力度越大。提前松手可取消。'
                : '按住左键向下拉杆，拉得越远，力度越大。松开左键击球。'
            }}
          </p>
          <label
            >瞄准辅助<select v-model.number="c.guide">
              <option value="0">专业 · 无辅助</option>
              <option value="1">标准 · 短线</option>
              <option value="2">新手 · 长线</option>
            </select></label
          >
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
          <label>碰撞音效<input type="checkbox" v-model="s.audio" /></label>
          <label
            >音效音量<input type="range" v-model.number="s.volume" min="0" max="1" step=".05"
          /></label>
          <button @click="menu('help')"><BookOpen />操作说明</button>
          <button class="gold" @click="s.panel = ''"><Play />继续游戏</button>
        </template>
        <template v-else-if="s.panel === 'help'">
          <h2>操作说明</h2>
          <label v-for="[key, txt] in keys" :key="key"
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
          <button class="gold" @click="reset(g.mode, g.practice, true)">下一局</button>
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
        </template>
      </div>
    </div>
  </main>
</template>
