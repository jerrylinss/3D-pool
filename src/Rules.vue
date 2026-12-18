<script setup lang="ts">
import { breakRails, type Chase } from './game'
import type { GameMode } from './model'
defineProps<{ mode: GameMode; chase: Chase; practice: boolean }>()
</script>
<template>
  <article class="guide-text">
    <h2>{{ mode === 'chase' ? '追分' : mode === 9 ? '美式九球' : '中式八球' }}规则</h2>
    <p v-if="practice" class="practice-note">
      自由练习中可打任意球，母球落袋后可重新摆放，清台完成练习。以下判罚和分数仅用于对战。
    </p>
    <template v-if="mode === 'chase'">
      <p>
        中式桌摆 {{ chase.count }} 颗目标球（1 至 {{ chase.count - 1 }} 号及 9 号）。1 号在最前，9
        号居中，所有目标球紧贴。双方轮流开局，累计积分。开球先碰 1 号，进球或至少
        {{ breakRails(chase.count) }} 颗目标球碰库。
      </p>
      <p>每杆先碰台上最小号，合法进球可继续。可借球进 9 号赢下本局。不设推杆和三球过线限制。</p>
      <dl>
        <dt>大金 · {{ chase.big }} 分</dt>
        <dd>开球有进球并连续清台，最后以 9 号为首碰目标打进。</dd>
        <dt>黄金9 · {{ chase.golden }} 分</dt>
        <dd>合法开球直接打进 9 号，单独计分。犯规进九须复位。</dd>
        <dt>小金 · {{ chase.small }} 分</dt>
        <dd>
          开球有进球后连续进攻中提前传进 9 号。换手时 1 和 9 号都在，接手后连续清台、最后打进 9
          号也算小金。
        </dd>
        <dt>普胜 · {{ chase.normal }} 分</dt>
        <dd>其余合法进 9 号的情况，包括接手后提前传进 9 号。</dd>
        <dt>犯规 · 对手 +{{ chase.foul }} 分</dt>
        <dd>
          对手获全场自由球，犯规进 9 号须复位。本局个人累计第三次犯规，判负且该次对手得
          {{ chase.foul * 2 }} 分，不再加普胜分。
        </dd>
      </dl>
    </template>
    <template v-else-if="mode === 8">
      <p>
        开球有进球或至少四颗目标球碰库。开球进黑八须复位，球局仍然开放。开放时不能先打黑八，合法首碰并打进同组球后确定全色和花色。
      </p>
      <p>
        打进本组球可继续，清完本组再合法打进黑八获胜。提前进黑八或进黑八同时犯规判负。普通犯规交出自由球，开球犯规按提示选择。
      </p>
    </template>
    <template v-else>
      <p>
        开球先碰 1 号，未进球时检查四球碰库和三球过线。合法开球后可选推杆，推杆后对手可以交还球权。
      </p>
      <p>
        每杆先碰最小号，合法进球可继续。合法打进 9 号获胜，允许借球。推杆或犯规进 9
        号须复位。犯规交出自由球，个人连续三次犯规判负。
      </p>
    </template>
    <p>常见犯规包括母球落袋、空杆、首碰错误，以及碰球后既未进球也没有球碰库。</p>
  </article>
</template>
<style scoped>
.guide-text {
  font-size: 14px;
  color: var(--rule-text, #d3e8ef);
  line-height: 1.7;
}
h2 {
  color: var(--rule-heading, #f3fcff);
}
dt {
  color: var(--highlight);
  font-weight: bold;
}
dd {
  margin: 1px 0 9px;
}
.practice-note {
  color: var(--highlight);
}
p:last-child {
  margin-bottom: 0;
}
</style>
