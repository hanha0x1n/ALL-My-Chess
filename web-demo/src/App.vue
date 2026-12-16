<!-- 普通对局的控制入口。管理选中、轮次提示、历史局面、音效和结算弹窗。
     棋盘组件上报点击编号，game.ts 生成新局面。当前仍是自由走子演示。 -->
<script setup lang="ts">
import { computed, ref } from 'vue'
import { playPiece } from './pieceSound'
import Finale from './components/Finale.vue'
import ChessBoard from './components/ChessBoard.vue'
import { labels, move, opening, type Game } from './game'

// 第一份记录是开局。最后一份始终是当前局面，已走步数要扣除开局。
const initial = (): Game => ({ pieces: opening(), turn: 'red' })
const history = ref<Game[]>([initial()])
const game = computed(() => history.value[history.value.length - 1]!)
const selected = ref<number | null>(null)
const message = ref('')
const overlay = ref<HTMLDialogElement>()
const playing = ref(false)

// 状态栏和按钮随局面更新。即使关掉结算弹窗，胜负记录仍会锁住悔棋。
const side = computed(() => game.value.winner ?? game.value.turn)
const canUndo = computed(() => !game.value.winner && !playing.value && history.value.length > 1)
const state = computed(() => labels[side.value] + (game.value.winner ? '获胜' : '行棋'))
const hint = computed(() => {
  if (game.value.winner) return '本局已结束，棋盘已锁定。'
  if (message.value) return message.value
  const piece = game.value.pieces.find(p => p.at === selected.value)
  return piece ? '已选「' + piece.name + '」，点落点移动，再点原处取消。' : '点选己方棋子，再点任意落点。'
})

// 两次点击组成一步。点己方棋子可以选中、换选或取消，点其他位置才尝试走子。
function choose(at: number) {
  if (playing.value || game.value.winner) return
  const piece = game.value.pieces.find(p => p.at === at)
  message.value = ''
  if (piece?.side === game.value.turn) {
    selected.value = selected.value === at ? null : at
    playPiece(selected.value === null ? 'place' : 'lift')
    return
  }
  if (selected.value === null) {
    message.value = '请先选择' + labels[game.value.turn] + '棋子。'
    return
  }
  const next = move(game.value, selected.value, at)
  if (!next) return
  // 走子成功后保留旧局面，落子声跟随移动动画。关闭动效时立即播放。
  history.value.push(next)
  playPiece('place', window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : .19)
  selected.value = null
  if (next.winner) play()
}

// 重新开始会清空整局历史，悔棋只移除最新的一份局面。
function reset() {
  history.value = [initial()]
  selected.value = null
  message.value = ''
}
function undo() {
  if (!canUndo.value) return
  history.value.pop()
  selected.value = null
  message.value = ''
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
      <small>v0.7.3</small>
    </header>
    <div class="status" aria-live="polite">
      <strong :class="side">{{ state }}</strong>
      <span>已行 <b>{{ history.length - 1 }}</b> 步</span>
    </div>
    <!-- 棋盘和绝杀效果共用同一块显示区域。 -->
    <div class="playfield">
      <div class="stage">
        <ChessBoard :game="game" :selected="selected" :playing="playing" @choose="choose" />
        <Finale v-if="playing" @done="finish" />
      </div>
    </div>
    <div class="info">
      <p>{{ hint }}</p>
      <p v-if="game.winner">可重播绝杀，或重新开始一局。</p>
      <p v-else>自由走子，不限走法。吃将或帅触发绝杀。</p>
    </div>
    <div class="actions">
      <button class="primary" :disabled="playing" @click="play">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5 20 12 6 20.5Z"/></svg>
        {{ game.winner ? '重播绝杀' : '预览绝杀' }}
      </button>
      <button :disabled="!canUndo" @click="undo">悔棋</button>
      <button :disabled="playing" @click="reset">重新开始</button>
    </div>
  </main>
  <dialog ref="overlay" aria-label="对局结果" @cancel.prevent="returnToBoard">
    <section v-if="game.winner" :class="game.winner">
      <span class="stamp">胜</span>
      <h2>{{ labels[game.winner] }}获胜</h2>
      <p>模拟绝杀 · 共 {{ history.length - 1 }} 步</p>
      <div class="results">
        <button @click="returnToBoard">返回棋盘</button>
        <button class="primary" @click="returnToBoard(); reset()">再来一局</button>
      </div>
    </section>
  </dialog>
</template>
