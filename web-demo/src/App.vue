<!-- 本地对局入口。管理实战、沙盘、回放与支招的切换，规则只在 game.ts 里执行。 -->
<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, shallowRef } from 'vue'
import { cancelPendingPlaces, playPiece } from './pieceSound'
import Finale from './components/Finale.vue'
import ChessBoard from './components/ChessBoard.vue'
import BoardActions from './components/BoardActions.vue'
import { replay, stepsOf } from './record'
import { labels, legalMoves, endings, type Game, type Side } from './game'
import { canUndo, choose, createSession, current, sandbox, undo, type Session } from './session'
import { notation } from './notation'
import { canSuggest } from './boardView'
import type { Step } from './rules/movement'

// 实战不随界面模式切换而丢失。沙盘从第零步开始，只能退回自己的起点。
const live = ref(createSession())
const trial = ref<Session>()
const session = computed(() => trial.value ?? live.value)
const game = computed(() => current(session.value))
const steps = computed(() => session.value.history.length - 1)
const overlay = ref<HTMLDialogElement>()
const playing = ref(false)
const flipped = ref(false)
const mine = computed<Side>(() => flipped.value ? 'black' : 'red')
const illegal = ref(false)
const frames = shallowRef<Game[]>([])
// 回放期间允许临时进入沙盘。保留原帧和游标，只有当前显示回放时才锁定棋盘。
const inReplay = computed(() => frames.value.length > 0)
const reviewing = computed(() => inReplay.value && !trial.value)
const cursor = ref(0)
const frame = computed(() => frames.value[cursor.value])
const shown = computed(() => reviewing.value ? frame.value! : game.value)
// 只允许正式终局回放，关闭结算弹窗不会重新开放翻转。
const canReview = computed(() => !!current(live.value).end &&
  !trial.value && !playing.value && !reviewing.value)
const selected = computed(() => reviewing.value ? null : session.value.selected)
const targets = computed(() => selected.value === null ? [] :
  legalMoves(game.value, selected.value).map(step => step.to))

// 支招只传一份副本。用户改变局面或离开模式时销毁旧任务，杜绝过期建议。
const advice = shallowRef<Step>()
const thinking = ref(false)
const failed = ref(false)
let worker: Worker | undefined
let timeout: number | undefined
function cancel() {
  window.clearTimeout(timeout)
  worker?.terminate()
  worker = undefined
  advice.value = undefined
  thinking.value = failed.value = false
  illegal.value = false
}
onUnmounted(cancel)
function requestAdvice() {
  if (reviewing.value || playing.value || !canSuggest(game.value,mine.value)) return
  const stop = advice.value || thinking.value
  cancel()
  if (stop) return
  const position = game.value
  const fail = () => { cancel(); failed.value = true }
  try {
    const task = new Worker(new URL('./advice.worker.ts',import.meta.url),{type:'module'})
    worker = task
    thinking.value = true
    task.onmessage = ({data}: MessageEvent<Step | undefined>) => {
      if (worker !== task || game.value !== position) return
      cancel()
      if (!data || !legalMoves(position,data.from).some(m => m.to === data.to)) return fail()
      advice.value = data
    }
    task.onerror = () => { if (task === worker) fail() }
    timeout = window.setTimeout(fail,8000)
    task.postMessage(JSON.parse(JSON.stringify(position)))
  } catch { fail() }
}
function toggleTrial() {
  if (playing.value || (!trial.value && shown.value.end)) return
  cancel()
  cancelPendingPlaces()
  // 沙盘沿用入口视角，整个推演过程都不能切换执棋方。
  trial.value = trial.value ? undefined : sandbox(shown.value)
}
function flip() {
  if (playing.value || trial.value || reviewing.value || game.value.end) return
  cancel()
  flipped.value = !flipped.value
}
function review() {
  if (!canReview.value) return
  cancelPendingPlaces()
  cancel()
  cursor.value = 0
  frames.value = replay(stepsOf(live.value.history))
}

// 实战、沙盘和回放共用落子时机。关闭动画时立即发声。
function playLanding() {
  playPiece('place', window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : .19)
}
// 仅用户实际切换了一手时发声，进出回放和沙盘均不算走棋。
function stepReplay(delta: -1 | 1) {
  const next = cursor.value + delta
  if (!reviewing.value || !frames.value[next]) return
  cursor.value = next
  if (delta === 1) playLanding()
  else playPiece('undo')
}
function exitReplay() {
  cancelPendingPlaces()
  frames.value = []
}

// 记谱和颜色都取走子前的行棋方。走子后的 turn 只用于提示谁需要应将。
const played = computed(() => {
  const before = frames.value[cursor.value - 1]
  const step = frame.value?.last
  if (!before || !step) return
  return { side:before.turn, text:labels[before.turn] + notation(before,step) }
})
const side = computed(() => shown.value.winner ?? shown.value.turn)
const state = computed(() => {
  const g = shown.value
  if (g.winner) return labels[g.winner] + '获胜'
  return g.end ? '和棋' : labels[g.turn] + '行棋'
})
const hint = computed(() => {
  const g = shown.value
  if (reviewing.value) {
    if (g.end) return endings[g.end] + ' · ' + state.value
    if (g.checked) return '将军 · ' + labels[g.turn] + '应将'
    return '目前只支持查看本次对局'
  }
  if (g.end) return endings[g.end] + ' · ' + (trial.value ? '模拟结束，可悔棋' : '本局已结束')
  if (advice.value) return '建议走 ' + notation(g,advice.value) + ' · 点棋子继续'
  if (thinking.value) return '正在计算推荐走法…'
  if (failed.value) return '未能取得建议，请重试。'
  if (g.checked) return '将军！' + labels[g.turn] + '必须先应将。'
  if (illegal.value) return '这一步不合法，请另选落点。'
  if (session.value.needsSelection) return '请先选择' + labels[g.turn] + '棋子。'
  const piece = g.pieces.find(p => p.at === selected.value)
  if (piece) return '已选「' + piece.name + '」 · ' + (targets.value.length ? targets.value.length + ' 个合法落点' : '无合法落点')
  return (trial.value ? '' : '我执' + (flipped.value ? '黑' : '红') + ' · ') + '请点选' + labels[g.turn] + '棋子'
})

function handlePoint(at: number) {
  if (playing.value || reviewing.value) return
  cancel()
  const result = choose(session.value, at)
  illegal.value = result === 'illegal'
  if (illegal.value || result === 'ignored') return
  if (result !== 'moved') {
    playPiece(result === 'selected' ? 'lift' : 'place')
    return
  }
  playLanding()
  if (trial.value) return
  if (game.value.end === 'checkmate') playing.value = true
  else if (game.value.end) nextTick(finish)
}
function handleUndo() {
  cancel()
  if (!playing.value && !reviewing.value && undo(session.value)) playPiece('undo')
}
function reset() {
  cancel()
  cancelPendingPlaces()
  if (trial.value) trial.value = sandbox(trial.value.history[0]!)
  else live.value = createSession()
}
function finish() {
  playing.value = false
  if (game.value.end && !trial.value) overlay.value?.showModal()
}
function returnToBoard() {
  overlay.value?.close()
}
</script>

<template>
  <main :class="{ simulation: trial }">
    <header>
      <span class="stamp">{{ trial ? '演' : '弈' }}</span>
      <h1>{{ trial ? '沙盘推演' : reviewing ? '本局回放' : '中国象棋' }}</h1>
      <small>v2.12.4</small>
    </header>
    <div v-if="reviewing" class="status replay-status" aria-live="polite">
      <strong v-if="played" :class="played.side">第 {{ cursor }} 手 · {{ played.text }}</strong>
      <strong v-else class="red">开局 · 红方先行</strong>
      <span>共 {{ steps }} 手</span>
    </div>
    <div v-else class="status" aria-live="polite">
      <strong :class="shown.end && !shown.winner ? null : side">{{ state }}</strong>
      <span>{{ trial ? '模拟' : '已行' }} <b>{{ steps }}</b> 步</span>
      <button v-if="trial" @click="toggleTrial">{{ inReplay ? '返回回放' : '返回实战' }}</button>
      <button v-else :disabled="!canReview" @click="review">本局回放</button>
    </div>
    <div class="playfield">
      <div class="stage">
        <ChessBoard :game="shown" :selected="advice ? null : selected" :targets="advice ? [] : targets"
          :flipped="flipped" :advice="advice" :playing="playing || reviewing" @choose="handlePoint">
          <span v-if="trial" class="trial-seal" aria-hidden="true">沙盘</span>
        </ChessBoard>
        <Finale v-if="playing" @done="finish" />
      </div>
    </div>
    <div class="info">
      <p role="status" :class="{ warning: !reviewing && shown.checked && !shown.end }">{{ hint }}</p>
      <p v-if="reviewing">{{ shown.end ? '可退回上一步进入沙盘' : '可从当前局面进入沙盘推演' }}</p>
      <p v-else-if="trial && inReplay">从{{ cursor ? '第 ' + cursor + ' 手后' : '开局' }}推演，不改变棋谱</p>
      <p v-else-if="trial">沙盘模拟中，走子不计入实战。</p>
      <p v-else-if="game.end">棋盘已锁定，可回放或重来。</p>
      <p v-else class="legend"><span>己方受威胁</span><span>对方可吃</span><span>可走</span></p>
    </div>
    <div v-if="reviewing" class="actions review">
      <button :disabled="cursor === 0" @click="stepReplay(-1)">上一步</button>
      <button :disabled="cursor === steps" @click="stepReplay(1)">下一步</button>
      <button class="primary" :disabled="!!shown.end" @click="toggleTrial">沙盘</button>
      <button @click="exitReplay">退出回放</button>
    </div>
    <BoardActions v-else :trial="!!trial" :locked="playing" :ended="!!game.end"
      :undoable="canUndo(session)" :can-advise="canSuggest(game,mine)"
      :suggesting="thinking || !!advice" :flipped="flipped"
      @trial="toggleTrial" @undo="handleUndo" @suggest="requestAdvice" @flip="flip" @reset="reset" />
  </main>
  <dialog ref="overlay" aria-label="对局结果" @cancel.prevent="returnToBoard">
    <section v-if="game.end" :class="game.winner">
      <span class="stamp">{{ game.winner ? '胜' : '和' }}</span>
      <h2>{{ state }}</h2>
      <p>{{ endings[game.end] }} · 共 {{ steps }} 步</p>
      <div class="results">
        <button @click="returnToBoard">返回棋盘</button>
        <button class="primary" @click="returnToBoard(); reset()">再来一局</button>
      </div>
    </section>
  </dialog>
</template>
