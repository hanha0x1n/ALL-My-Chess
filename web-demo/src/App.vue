<!-- 本地对局入口。管理实战、沙盘、回放与支招的切换，规则只在 game.ts 里执行。 -->
<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, shallowRef } from 'vue'
import { playPiece } from './pieceSound'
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
const reviewing = computed(() => frames.value.length > 0)
// 只允许正式终局回放，关闭结算弹窗不会重新开放翻转。
const canReview = computed(() => !!current(live.value).end &&
  !trial.value && !playing.value && !reviewing.value)
const cursor = ref(0)
const shown = computed(() => frames.value[cursor.value] ?? game.value)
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
  if (playing.value || reviewing.value || (!trial.value && game.value.end)) return
  cancel()
  trial.value = trial.value ? undefined : sandbox(game.value)
}
function flip() {
  if (playing.value || reviewing.value || game.value.end) return
  cancel()
  flipped.value = !flipped.value
}
function review() {
  if (!canReview.value) return
  cancel()
  cursor.value = 0
  frames.value = replay(stepsOf(live.value.history))
}

// 回放先显示手数和棋谱，再另行说明将军或终局，最后一手也能看到棋谱。
const side = computed(() => shown.value.winner ?? shown.value.turn)
const state = computed(() => {
  const g = shown.value
  if (g.winner) return labels[g.winner] + '获胜'
  return g.end ? '和棋' : labels[g.turn] + '行棋'
})
const hint = computed(() => {
  const g = shown.value
  if (reviewing.value) return cursor.value && g.last ?
    '第 ' + cursor.value + ' 手　' + notation(frames.value[cursor.value-1]!,g.last) : '开局 · 红方先行'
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
  playPiece('place', window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : .19)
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
  if (trial.value) trial.value = sandbox(current(live.value))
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
      <h1>{{ trial ? '沙盘推演' : '中国象棋' }}</h1>
      <small>v2.12.2</small>
    </header>
    <div class="status" aria-live="polite">
      <strong :class="shown.end && !shown.winner ? null : side">{{ state }}</strong>
      <span v-if="reviewing">回放 <b>{{ cursor }}</b> / {{ steps }}</span>
      <template v-else>
        <span>{{ trial ? '模拟' : '已行' }} <b>{{ steps }}</b> 步</span>
        <button v-if="trial" @click="toggleTrial">返回实战</button>
        <button v-else :disabled="!canReview" @click="review">本局回放</button>
      </template>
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
      <p role="status" :class="{ warning: shown.checked && !shown.end }">{{ hint }}</p>
      <p v-if="reviewing">{{ shown.end ? endings[shown.end] + ' · ' + state : shown.checked ? '将军 · ' + labels[shown.turn] + '应将' : '目前只支持查看本次对局' }}</p>
      <p v-else-if="trial">沙盘模拟中，走子不计入实战。</p>
      <p v-else-if="game.end">棋盘已锁定，可回放或重来。</p>
      <p v-else class="legend"><span>己方受威胁</span><span>对方可吃</span><span>可走</span></p>
    </div>
    <div v-if="reviewing" class="actions review">
      <button :disabled="cursor === 0" @click="cursor--">上一步</button>
      <button :disabled="cursor === steps" @click="cursor++">下一步</button>
      <button class="primary" @click="frames = []">退出回放</button>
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
