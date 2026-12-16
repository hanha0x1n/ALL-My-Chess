<script setup lang="ts">
import { computed } from 'vue'
import { COLUMNS, POINT_COUNT, ROWS, coordinates } from '../coordinates'
import { labels, type Game, type Piece } from '../game'

const props = defineProps<{ game: Game; selected: number | null; playing: boolean }>()
defineEmits<{ choose: [at: number] }>()
const cells = computed(() => {
  const points = Array<Piece | undefined>(POINT_COUNT).fill(undefined)
  for (const piece of props.game.pieces) points[piece.at] = piece
  return points
})
// 字图顺序与 tools/render_pieces.py 一致。独立于 Android 系统的字体回退。
const glyphs = { black: '車馬象士将砲卒', red: '車馬相仕帅炮兵' }
const marks = [19, 25, 27, 29, 31, 33, 35, 54, 56, 58, 60, 62, 64, 70].map(coordinates)
const corners = [0, 1, 2, 3]
function pieceTransform(at: number) {
  const { row, column } = coordinates(at)
  return `translate(${column * 100}%, ${row * 100}%)`
}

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
    <div class="board" role="group" aria-label="中国象棋棋盘，黑方在上">
      <svg class="grid" viewBox="0 0 900 1000" aria-hidden="true">
        <g stroke="currentColor" fill="none" stroke-width="2.3">
          <path v-for="n in ROWS" :key="n" :d="'M50 ' + (100*n-50) + 'h800'" />
          <path v-for="n in COLUMNS - 2" :key="'v'+n" :d="'M' + (100*n+50) + ' 50v400m0 100v400'" />
          <path d="M50 50V950M850 50V950M350 50l200 200M550 50L350 250M350 750l200 200M550 750L350 950" />
          <rect x="42" y="42" width="816" height="916" stroke-width="4" />
          <g v-for="{ row, column } in marks" :key="`m${row}-${column}`"
            :transform="`translate(${50 + column * 100} ${50 + row * 100})`">
            <template v-for="k in corners" :key="k">
              <path v-if="(column !== 0 || k === 0 || k === 3) && (column !== COLUMNS - 1 || k === 1 || k === 2)"
                d="M8 24V8H24" :transform="'rotate('+k*90+')'" stroke-width="3" />
            </template>
          </g>
        </g>
        <g text-anchor="middle" fill="currentColor" font-size="60" font-family="KaiTi, STKaiti, serif">
          <text x="242" y="521">楚　河</text>
          <text x="658" y="521">汉　界</text>
        </g>
      </svg>
      <button v-for="(piece, at) in cells" :key="at" class="point" :data-at="at"
        :aria-label="describe(at,piece)" :aria-pressed="selected===at" :disabled="playing || !!game.winner"
        :class="{ origin: game.last?.from === at }" @click="$emit('choose', at)" />
      <div v-for="piece in game.pieces" :key="'piece'+piece.id" aria-hidden="true"
        class="token" :class="[piece.side, { selected: selected===piece.at, recent: game.last?.to===piece.at }]"
        :style="{ transform: pieceTransform(piece.at) }">
        <span class="disc" :style="{ backgroundPositionX: glyphs[piece.side].indexOf(piece.name) * 100 / 6 + '%' }" />
      </div>
    </div>
  </div>
</template>

<style scoped>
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
  aspect-ratio: 9 / 10;
  container-type: inline-size;
  display:grid;
  grid-template-columns: repeat(9,1fr);
  grid-template-rows: repeat(10,1fr);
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
.grid { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; filter:drop-shadow(0 1px 0 #ffffff90) }
.point {
  position:relative; padding:0; border:0; background:none;
  display:grid; place-items:center; -webkit-tap-highlight-color: transparent;
}
.point:focus-visible { outline:3px solid #08665d; outline-offset:-3px; z-index:4 }
.point:disabled { background:transparent; cursor:default }
.origin::before {
  content:''; position:absolute; inset:31%; border:max(1.5px,.3cqw) solid white; border-radius:50%;
  background:radial-gradient(circle,#fff 0 32%, #fff7 40%, transparent 65%);
  box-shadow:0 0 5px #394d44,0 0 10px #fff;
}
.token {
  position:absolute; left:0; top:0; width:calc(100% / 9); height:10%; pointer-events:none;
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
