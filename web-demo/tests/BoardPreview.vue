<!-- v1.4 的独立练习。切换四份局面，验证棋子能随数据出现、移位或消失。
     此页没有走子、音效和胜负逻辑，方便单独检查绘制。 -->
<script setup lang="ts">
import { shallowRef } from 'vue'
import ChessBoard from '../src/components/ChessBoard.vue'
import { opening, type Game } from '../src/game'

const initial = opening()
// 同一枚左红炮只改位置。右炮仍在 70，方便比较。
const middle = initial.map(piece => piece.id === 25 ? { ...piece, at: 67 } : piece)
// 故意调换数据顺序，检查贴图和位置会不会跟着数组下标跑。
const three = middle.filter(piece => piece.kind === 'general' || piece.id === 25).reverse()

const examples: { title: string; note: string; game: Game }[] = [
  { title: '标准开局', note: '左红炮在 64，右红炮在 70。', game: { pieces: initial, turn: 'red' } },
  { title: '中炮', note: '25 号红炮从 64 到 67，右炮留在原位。',
    game: { pieces: middle, turn: 'black', last: { from: 64, to: 67 } } },
  { title: '三子', note: '只保留将、帅和 25 号红炮，倒序传入。', game: { pieces: three, turn: 'black' } },
  { title: '空盘', note: '棋子全部移除，仍有 90 个交叉点。', game: { pieces: [], turn: 'red' } },
]
const current = shallowRef(examples[0]!)
</script>

<template>
  <section class="preview" aria-label="棋子绘制实验">
    <header><span class="stamp">弈</span><h1>棋子绘制</h1><small>v1.4</small></header>
    <nav aria-label="切换局面">
      <button v-for="sample in examples" :key="sample.title"
        :aria-pressed="sample === current" @click="current = sample">{{ sample.title }}</button>
    </nav>
    <!-- 练习页只切换示例，棋盘本身不接收操作。 -->
    <div inert>
      <ChessBoard :game="current.game" :selected="null" :playing="false" />
    </div>
    <p aria-live="polite"><strong>{{ current.game.pieces.length }} 枚</strong>{{ current.note }}</p>
  </section>
</template>

<style scoped>
.preview { padding:0; width:min(100%, 550px, max(310px, 100svh - 265px)); display:grid; grid-template-columns:minmax(0,1fr); gap:16px }
/* 练习页按单列排列，不沿用普通对局标题在网格中的命名区域。 */
header { grid-area:auto; justify-content:center }
nav { display:grid; grid-template-columns:1.6fr repeat(3,1fr); gap:6px }
nav button { padding:10px 0; justify-content:center; font-size:15px; white-space:nowrap }
nav button[aria-pressed=true] { color:white; background:var(--ink) }
p { padding:12px; background:#fffbedee; border-radius:8px; font-size:14px }
strong { color:var(--verm); margin-right:10px; white-space:nowrap }
</style>
