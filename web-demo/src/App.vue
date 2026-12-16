<!-- 普通对局的页面入口。显示轮次与提示，控制音效和结算弹窗。
     棋盘上报点击编号，session.ts 管理选中与历史，game.ts 生成新局面。回放独立重算。 -->
<script setup lang="ts">
import { computed, nextTick, ref, shallowRef } from 'vue'
import { playPiece } from './pieceSound'
import Finale from './components/Finale.vue'
import ChessBoard from './components/ChessBoard.vue'
import { replay, stepsOf } from './record'
import { labels, legalMoves, endings, type Game } from './game'
import { canUndo, choose, createSession, current, undo } from './session'

// 同一份局面驱动棋盘、计数和提示，组件不单独保存棋子位置。
const session = ref(createSession())
const game = computed(() => current(session.value))
const steps = computed(() => session.value.history.length - 1)
const overlay = ref<HTMLDialogElement>()
const playing = ref(false)

// 实战和回放分开。退回实战时，保留原先的选择、悔棋历史和终局锁定。
const frames = shallowRef<Game[]>([])
const reviewing = computed(() => frames.value.length > 0)
const cursor = ref(0)
const shown = computed(() => frames.value[cursor.value] ?? game.value)
const selected = computed(() => reviewing.value ? null : session.value.selected)
const targets = computed(() => selected.value === null ? [] :
  legalMoves(game.value, selected.value).map(step => step.to))
const illegal = ref(false)

function review() {
  if (playing.value || !steps.value) return
  cursor.value = 0
  frames.value = replay(stepsOf(session.value.history))
}

const side = computed(() => shown.value.winner ?? shown.value.turn)
const undoEnabled = computed(() => !playing.value && canUndo(session.value))
const state = computed(() => {
  const g = shown.value
  if (g.winner) return labels[g.winner] + '获胜'
  return g.end ? '和棋' : labels[g.turn] + '行棋'
})
const hint = computed(() => {
  const g = shown.value
  if (g.end) return endings[g.end] + ' · 本局已结束'
  if (g.checked) return '将军！' + labels[g.turn] + '必须先应将。'
  if (reviewing.value) return cursor.value ? '第 ' + cursor.value + ' 手' : '开局 · 红方先行'
  if (illegal.value) return '这一步不合法，请另选落点。'
  if (session.value.needsSelection) return '请先选择' + labels[g.turn] + '棋子。'
  const piece = g.pieces.find(p => p.at === selected.value)
  if (!piece) return '请点选' + labels[g.turn] + '棋子。'
  return '已选「' + piece.name + '」 · ' + (targets.value.length ? targets.value.length + ' 个合法落点' : '无合法落点')
})

// 选子和取消只触发拿放音效。走子成功后等待移动动画接近结束再播放落子声。
function handlePoint(at: number) {
  if (playing.value || reviewing.value) return
  const result = choose(session.value, at)
  illegal.value = result === 'illegal'
  if (illegal.value || result === 'ignored') return
  if (result !== 'moved') {
    playPiece(result === 'selected' ? 'lift' : 'place')
    return
  }
  playPiece('place', window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : .19)
  if (game.value.end === 'checkmate') play()
  else if (game.value.end) nextTick(finish)
}

// 只有实际退回一步才发声，预览动画、开局和终局都不会误触发。
function handleUndo() {
  illegal.value = false
  if (!playing.value && undo(session.value)) playPiece('undo')
}

function reset() {
  illegal.value = false
  session.value = createSession()
}

// 预览和实际绝杀共用一个动效，只有胜负状态能触发结算和锁盘。
function play() {
  if (game.value.end && game.value.end !== 'checkmate') return finish()
  playing.value = true
}
function finish() {
  playing.value = false
  if (game.value.end) overlay.value?.showModal()
}
// 只关弹窗，保留终局供玩家查看。
function returnToBoard() {
  overlay.value?.close()
}
</script>

<template>
  <main>
    <header>
      <span class="stamp">弈</span>
      <h1>中国象棋</h1>
      <small>v2.12</small>
    </header>
    <div class="status" aria-live="polite">
      <strong :class="shown.end && !shown.winner ? null : side">{{ state }}</strong>
      <span v-if="reviewing">回放 <b>{{ cursor }}</b> / {{ steps }}</span>
      <template v-else>
        <span>已行 <b>{{ steps }}</b> 步</span>
        <button :disabled="!steps || playing" @click="review">棋谱回放</button>
      </template>
    </div>
    <!-- 棋盘和绝杀效果共用同一块显示区域。 -->
    <div class="playfield">
      <div class="stage">
        <ChessBoard :game="shown" :selected="selected" :targets="targets"
          :playing="playing || reviewing" @choose="handlePoint" />
        <Finale v-if="playing" @done="finish" />
      </div>
    </div>
    <div class="info">
      <p role="status" :class="{ warning: shown.checked && !shown.end }">{{ hint }}</p>
      <p v-if="reviewing">仅查看棋谱，退出后回到原局面。</p>
      <p v-else-if="game.end">棋盘已锁定，可回放或重新开始。</p>
      <p v-else>绿点可走，金圈可吃。再点原棋可取消。</p>
    </div>
    <div v-if="reviewing" class="actions review">
      <button :disabled="cursor === 0" @click="cursor--">上一步</button>
      <button :disabled="cursor === steps" @click="cursor++">下一步</button>
      <button class="primary" @click="frames = []">退出回放</button>
    </div>
    <div v-else class="actions">
      <button class="primary" :disabled="playing" @click="play">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5 20 12 6 20.5Z"/></svg>
        {{ game.end === 'checkmate' ? '重播绝杀' : game.end ? '查看结果' : '预览绝杀' }}
      </button>
      <button :disabled="!undoEnabled" @click="handleUndo">悔棋</button>
      <button :disabled="playing" @click="reset">重新开始</button>
    </div>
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
