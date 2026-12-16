<script setup lang="ts">
import { computed, ref } from 'vue'
import ChessBoard from './components/ChessBoard.vue'
import { labels, move, opening, type Game } from './game'

const initial = (): Game => ({ pieces: opening(), turn: 'red' })
const history = ref<Game[]>([initial()])
const game = computed(() => history.value[history.value.length - 1]!)
const selected = ref<number | null>(null)
const message = ref('')
const overlay = ref<HTMLDialogElement>()
const film = ref<HTMLVideoElement>()
const playing = ref(false)
let timer: number | undefined
const side = computed(() => game.value.winner ?? game.value.turn)
const canUndo = computed(() => !game.value.winner && !playing.value && history.value.length > 1)
const state = computed(() => labels[side.value] + (game.value.winner ? '获胜' : '行棋'))
const hint = computed(() => {
  if (game.value.winner) return '本局已结束，棋盘已锁定。'
  if (message.value) return message.value
  const piece = game.value.pieces.find(p => p.at === selected.value)
  return piece ? '已选「' + piece.name + '」，点落点移动，再点原处取消。' : '点选己方棋子，再点任意落点。'
})
function choose(at: number) {
  if (playing.value || game.value.winner) return
  const piece = game.value.pieces.find(p => p.at === at)
  message.value = ''
  if (piece?.side === game.value.turn) {
    selected.value = selected.value === at ? null : at
    return
  }
  if (selected.value === null) {
    message.value = '请先选择' + labels[game.value.turn] + '棋子。'
    return
  }
  const next = move(game.value, selected.value, at)
  if (!next) return
  history.value.push(next)
  selected.value = null
  if (next.winner) play()
}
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
// 在用户点按事件里直接发起播放。视频仅负责表现，播完、跳过和失败都不改变棋局。
function play() {
  if (playing.value || !film.value || !overlay.value) return
  playing.value = true
  overlay.value.showModal()
  const video = film.value
  // 终局按胜方取片，局中预览按当前行棋方取片。
  video.src = side.value === 'red' ? '/finale.mp4' : '/finale-black.mp4'
  timer = window.setTimeout(() => finish(true), 8500)
  video.play().catch(error => {
    if (error.name !== 'AbortError') finish(true)
  })
}
function finish(failed = false) {
  if (!playing.value) return
  playing.value = false
  window.clearTimeout(timer)
  film.value?.pause()
  if (failed) message.value = '短片暂时无法播放，可返回棋盘。'
  if (!game.value.winner && !failed) overlay.value?.close()
}
function returnToBoard() {
  if (playing.value) finish()
  else overlay.value?.close()
}
</script>

<template>
  <main>
    <header>
      <span class="stamp">弈</span>
      <h1>中国象棋</h1>
      <small>v0.7.1</small>
    </header>
    <div class="status" aria-live="polite">
      <strong :class="side">{{ state }}</strong>
      <span>已行 <b>{{ history.length - 1 }}</b> 步</span>
    </div>
    <div class="playfield">
      <ChessBoard :game="game" :selected="selected" @choose="choose" />
    </div>
    <div class="info">
      <p>{{ hint }}</p>
      <p v-if="game.winner">可重播绝杀，或重新开始一局。</p>
      <p v-else>自由走子，不限走法。吃将或帅触发绝杀。</p>
    </div>
    <div class="actions">
      <button class="primary" @click="play">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5 20 12 6 20.5Z"/></svg>
        {{ game.winner ? '重播绝杀' : '预览绝杀' }}
      </button>
      <button :disabled="!canUndo" @click="undo">悔棋</button>
      <button @click="reset">重新开始</button>
    </div>
  </main>
  <dialog ref="overlay" aria-label="绝杀动画" @cancel.prevent="returnToBoard">
    <video ref="film" v-show="playing" :aria-label="labels[side] + '胜 · 绝杀'" muted playsinline
      @ended="finish()" @error="finish(true)" />
    <button class="skip" v-show="playing" @click="finish()">跳过</button>
    <section v-if="!playing" :class="game.winner">
      <span class="stamp">{{ game.winner ? '胜' : '弈' }}</span>
      <h2>{{ game.winner ? labels[game.winner] + '获胜' : '短片未能播放' }}</h2>
      <p v-if="game.winner">模拟绝杀 · 共 {{ history.length - 1 }} 步</p>
      <div class="results">
        <button @click="returnToBoard">返回棋盘</button>
        <button v-if="game.winner" class="primary" @click="returnToBoard(); reset()">再来一局</button>
      </div>
    </section>
  </dialog>
</template>
