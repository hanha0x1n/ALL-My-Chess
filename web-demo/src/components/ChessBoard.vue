<!-- 将底图、90 个点击区和棋子叠在同一块棋盘上，显示选中和上一步标记。
     点击只上报编号。由 App.vue 决定选子或落子，棋局数据由外部传入。 -->
<script setup lang="ts">
import { computed } from 'vue'
import BoardGrid from './BoardGrid.vue'
import { COLUMNS, POINT_COUNT, ROWS, coordinates } from '../coordinates'
import { labels, type Game, type Piece } from '../game'

const props = defineProps<{ game: Game; selected: number | null; playing: boolean }>()
defineEmits<{ choose: [at: number] }>()
// 空位也可以被点到，所以先建满 90 个位置，再按编号放入现有棋子。
const cells = computed(() => {
  const points = Array<Piece | undefined>(POINT_COUNT).fill(undefined)
  for (const piece of props.game.pieces) points[piece.at] = piece
  return points
})
// 字图顺序与 tools/render_pieces.py 一致。独立于 Android 系统的字体回退。
// 种类决定贴图列，阵营决定行。切换中文显示名不影响棋子的外观。
const glyphColumn: Record<Piece['kind'], number> = {
  rook: 0, horse: 1, elephant: 2, advisor: 3, general: 4, cannon: 5, pawn: 6,
}
const boardSize = { '--columns': COLUMNS, '--rows': ROWS }

// 位移百分比按单个格子的宽高计算，棋子因此能随棋盘一起缩放。
function pieceTransform(at: number) {
  const { row, column } = coordinates(at)
  return `translate(${column * 100}%, ${row * 100}%)`
}

// 程序行列从 0 开始，给屏幕阅读器的描述从 1 开始。
function describe(at: number, piece?: Piece) {
  const { row, column } = coordinates(at)
  const point = `第${row + 1}行第${column + 1}列`
  const trace = props.game.last?.from === at ? '，上一步起点' :
    props.game.last?.to === at ? '，上一步落点' : ''
  return point + trace + (piece ? labels[piece.side] + piece.name : '空位')
}
</script>

<template>
  <div class="frame">
    <div class="board" :style="boardSize" role="group" aria-label="中国象棋棋盘，黑方在上">
      <BoardGrid />
      <!-- 交叉点负责点击，棋子图层只负责显示。棋子移动后仍保留原来的身份。 -->
      <button v-for="(piece, at) in cells" :key="at" class="point" :data-at="at"
        :aria-label="describe(at,piece)" :aria-pressed="selected===at" :disabled="playing || !!game.winner"
        :class="{ origin: game.last?.from === at }" @click="$emit('choose', at)" />
      <div v-for="piece in game.pieces" :key="'piece'+piece.id" aria-hidden="true"
        class="token" :class="[piece.side, { selected: selected===piece.at, recent: game.last?.to===piece.at }]"
        :style="{ transform: pieceTransform(piece.at) }">
        <span class="disc" :style="{ backgroundPositionX: glyphColumn[piece.kind] * 100 / 6 + '%' }" />
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 木框、底纹和线条颜色。更换主题时先看这里。 */
.frame {
  width: 100%;
  padding: 1.6%;
  border-radius: 2.5%;
  background: linear-gradient(132deg,#ab7043,#68351e 36%,#4b2b1f 72%,#935932);
  box-shadow: inset 0 0 0 2px #693e29, inset 0 0 0 4px #c08b53,0 4px 0 #43251a,0 18px 34px #152e2842;
}
.board {
  position: relative;
  width: 100%;
  aspect-ratio: var(--columns) / var(--rows);
  container-type: inline-size;
  display:grid;
  grid-template-columns: repeat(var(--columns),1fr);
  grid-template-rows: repeat(var(--rows),1fr);
  color: #657362;
  border-radius: 1%;
  overflow: visible;
  background:
    linear-gradient(#fffffe59,#d9e5cf26),url('/mountains.jpg') center top / 100% 320%, #c1c9b5;
  background-blend-mode: soft-light, multiply, normal;
  box-shadow: inset 0 0 18px #293b32a3;
  touch-action: manipulation;
  user-select:none;
  -webkit-user-select:none;
}
.point {
  position:relative; padding:0; border:0; background:none;
  display:grid; place-items:center; -webkit-tap-highlight-color: transparent;
}
.point:focus-visible { outline:3px solid #08665d; outline-offset:-3px; z-index:4 }
.point:disabled { background:transparent; cursor:default }
/* 上一步的起点是空位，白圈跟随交叉点；终点的光环跟随棋子。 */
.origin::before {
  content:''; position:absolute; inset:31%; border:max(1.5px,.3cqw) solid white; border-radius:50%;
  background:radial-gradient(circle,#fff 0 32%, #fff7 40%, transparent 65%);
  box-shadow:0 0 5px #394d44,0 0 10px #fff;
}
.token {
  position:absolute; left:0; top:0; width:calc(100% / var(--columns)); height:calc(100% / var(--rows)); pointer-events:none;
  display:grid; place-items:center; transition:transform .21s ease-out;
}
.disc {
  width:88%; aspect-ratio:1;
  background:url('/pieces.png') 0 0 / 700% 200% no-repeat;
  filter:drop-shadow(.15cqw .6cqw .34cqw #27160580);
  transition:transform .15s ease-in, filter .15s ease-in;
}
@media (max-resolution:1.5dppx) {
  .disc { background-image:url('/pieces-small.png') }
}
.red .disc { background-position-y:100% }
/* 棋子平移时先保持悬空，最后一段再着盘。 */
.recent:not(.selected) .disc { transition-delay:.08s }
/* 上一步留下静态珠白光环，当前选择抬起并显示四角。 */
.recent { z-index:1 }
.recent::before {
  content:''; position:absolute; inset:-4%; border:max(2px,.53cqw) solid white; border-radius:50%;
  box-shadow:0 0 .38cqw #344033,0 0 1.2cqw .26cqw white,inset 0 0 1cqw white;
}
.selected { z-index:2 }
.selected .disc { transform:translateY(-21%) scale(1.035); filter:drop-shadow(.25cqw 2.15cqw .62cqw #192017a8); transition-timing-function:ease-out }
.selected::before {
  content:''; position:absolute; inset:4%; border-radius:50%; background:#04ad7f66;
  box-shadow:0 .12cqw .95cqw .19cqw #08a17c66;
}
.selected::after {
  content:''; position:absolute; inset:-3% -2% 0; border-radius:12%;
  --line:linear-gradient(#006b54 0 0);
  background:
    var(--line) left top, var(--line) right top, var(--line) left bottom, var(--line) right bottom,
    var(--line) left top, var(--line) right top, var(--line) left bottom, var(--line) right bottom;
  background-repeat:no-repeat;
  background-size:27% 6%,27% 6%,27% 6%,27% 6%,6% 27%,6% 27%,6% 27%,6% 27%;
  filter:drop-shadow(0 0 1px #fff);
}
@media (prefers-reduced-motion: reduce) { .token,.disc {transition:none} }
</style>
