<!-- 普通对局的页面入口。显示轮次与提示，控制音效和结算弹窗。
     棋盘上报点击编号，session.ts 管理选中与历史，game.ts 生成新局面。当前仍是自由走子演示。 -->
<script setup lang="ts">
import { computed, ref } from 'vue'
import { playPiece } from './pieceSound'
import Finale from './components/Finale.vue'
import ChessBoard from './components/ChessBoard.vue'
import { labels } from './game'
import { canUndo, choose, createSession, current, undo } from './session'

// 同一份局面驱动棋盘、计数和提示，组件不单独保存棋子位置。
const session = ref(createSession())
const game = computed(() => current(session.value))
const steps = computed(() => session.value.history.length - 1)
const overlay = ref<HTMLDialogElement>()
const playing = ref(false)

// 状态栏和按钮随局面更新。即使关掉结算弹窗，胜负记录仍会锁住悔棋。
const side = computed(() => game.value.winner ?? game.value.turn)
const undoEnabled = computed(() => !playing.value && canUndo(session.value))
const state = computed(() => labels[side.value] + (game.value.winner ? '获胜' : '行棋'))
const hint = computed(() => {
  if (game.value.winner) return '本局已结束，棋盘已锁定。'
  if (session.value.needsSelection) return '请先选择' + labels[game.value.turn] + '棋子。'
  const piece = game.value.pieces.find(p => p.at === session.value.selected)
  return piece ? '已选「' + piece.name + '」，再点原处可取消。' : '点选己方棋子，再点任意落点。'
})

// 选子和取消只触发拿放音效。走子成功后等待移动动画接近结束再播放落子声。
function handlePoint(at: number) {
  if (playing.value) return
  const result = choose(session.value, at)
  if (result === 'ignored') return
  if (result !== 'moved') {
    playPiece(result === 'selected' ? 'lift' : 'place')
    return
  }
  playPiece('place', window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : .19)
  if (game.value.winner) play()
}

// 只有实际退回一步才发声，预览动画、开局和终局都不会误触发。
function handleUndo() {
  if (!playing.value && undo(session.value)) playPiece('undo')
}

function reset() {
  session.value = createSession()
}

// 预览和实际绝杀共用一个动效，只有胜负状态能触发结算和锁盘。
function play() {
  playing.value = true
}
function finish() {
  playing.value = false
  if (game.value.winner) overlay.value?.showModal()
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
      <small>v1.9.1</small>
    </header>
    <div class="status" aria-live="polite">
      <strong :class="side">{{ state }}</strong>
      <span>已行 <b>{{ steps }}</b> 步</span>
    </div>
    <!-- 棋盘和绝杀效果共用同一块显示区域。 -->
    <div class="playfield">
      <div class="stage">
        <ChessBoard :game="game" :selected="session.selected" :playing="playing" @choose="handlePoint" />
        <Finale v-if="playing" @done="finish" />
      </div>
    </div>
    <div class="info">
      <p>{{ hint }}</p>
      <p v-if="game.winner">可重播绝杀，或重新开始一局。</p>
      <p v-else>自由走子，吃将或帅触发绝杀。</p>
    </div>
    <div class="actions">
      <button class="primary" :disabled="playing" @click="play">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5 20 12 6 20.5Z"/></svg>
        {{ game.winner ? '重播绝杀' : '预览绝杀' }}
      </button>
      <button :disabled="!undoEnabled" @click="handleUndo">悔棋</button>
      <button :disabled="playing" @click="reset">重新开始</button>
    </div>
  </main>
  <dialog ref="overlay" aria-label="对局结果" @cancel.prevent="returnToBoard">
    <section v-if="game.winner" :class="game.winner">
      <span class="stamp">胜</span>
      <h2>{{ labels[game.winner] }}获胜</h2>
      <p>模拟绝杀 · 共 {{ steps }} 步</p>
      <div class="results">
        <button @click="returnToBoard">返回棋盘</button>
        <button class="primary" @click="returnToBoard(); reset()">再来一局</button>
      </div>
    </section>
  </dialog>
</template>
