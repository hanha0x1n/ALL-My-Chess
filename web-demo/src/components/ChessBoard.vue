<script setup lang="ts">
import { computed } from 'vue'
import { labels, type Game, type Piece } from '../game'

const props = defineProps<{ game: Game; selected: number | null }>()
defineEmits<{ choose: [at: number] }>()
const cells = computed(() => {
  const points = Array<Piece | undefined>(90).fill(undefined)
  for (const piece of props.game.pieces) points[piece.at] = piece
  return points
})
const marks = [19, 25, 27, 29, 31, 33, 35, 54, 56, 58, 60, 62, 64, 70]
const corners = [0, 1, 2, 3]
function describe(at: number, piece?: Piece) {
  const point = '第' + (Math.floor(at / 9) + 1) + '行第' + (at % 9 + 1) + '列'
  return point + (piece ? labels[piece.side] + piece.name : '空位')
}
</script>

<template>
  <div class="frame">
    <div class="board" role="group" aria-label="中国象棋棋盘，黑方在上">
      <svg class="grid" viewBox="0 0 900 1000" aria-hidden="true">
        <g stroke="currentColor" fill="none" stroke-width="2.3">
          <path v-for="n in 10" :key="n" :d="'M50 ' + (100*n-50) + 'h800'" />
          <path v-for="n in 7" :key="'v'+n" :d="'M' + (100*n+50) + ' 50v400m0 100v400'" />
          <path d="M50 50V950M850 50V950M350 50l200 200M550 50L350 250M350 750l200 200M550 750L350 950" />
          <rect x="42" y="42" width="816" height="916" stroke-width="4" />
          <g v-for="m in marks" :key="'m'+m" :transform="'translate('+(50+100*(m%9))+' '+(50+Math.floor(m/9)*100)+')'">
            <template v-for="k in corners" :key="k">
              <path v-if="(m%9!==0 || k===0 || k===3) && (m%9!==8 || k===1 || k===2)"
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
        :aria-label="describe(at,piece)" :aria-pressed="selected===at"
        :class="{ origin: game.last?.from === at }" @click="$emit('choose', at)" />
      <div v-for="piece in game.pieces" :key="'piece'+piece.id" aria-hidden="true"
        class="token" :class="[piece.side, { selected: selected===piece.at, recent: game.last?.to===piece.at }]"
        :style="{transform: 'translate('+(piece.at%9*100)+'%,'+Math.floor(piece.at/9)*100+'%)'}">
        <span>{{ piece.name }}</span>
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
  color: #79502e;
  border-radius: 1%;
  overflow: hidden;
  background: repeating-linear-gradient(96deg,#8e571507 0 2px,transparent 3px 7px),
    radial-gradient(ellipse at 30% 15%,#ffe9b9,#f5d49b 58%,#ecbf7d);
  box-shadow: inset 0 0 18px #663a1c6e;
  touch-action: manipulation;
  user-select:none;
  -webkit-user-select:none;
}
.grid { position:absolute; inset:0; width:100%; height:100%; pointer-events:none }
.point {
  position:relative; padding:0; border:0; background:none;
  display:grid; place-items:center; -webkit-tap-highlight-color: transparent;
}
.point:focus-visible { outline:3px solid #08665d; outline-offset:-3px; z-index:4 }
.origin::before {
  content:''; width:24%; aspect-ratio:1; border: 2px solid white; border-radius:50%; box-shadow:0 0 4px #673813;
}
.token {
  position:absolute; left:0; top:0; width:calc(100% / 9); height:10%; pointer-events:none;
  display:grid; place-items:center; transition:transform .21s ease-out;
}
.token span {
  position:relative; display:grid; place-items:center; width:88%; aspect-ratio:1;
  border-radius:50%; color:#192f30; border: max(1px,.22cqw) solid #764825;
  font: bold 6.1cqw/1 KaiTi,STKaiti,"Songti SC",serif;
  background: radial-gradient(circle at 39% 32%,#fffae7,#ffdfa3 73%,#f4b963);
  box-shadow: inset 0 1px 1px #fff,0 .42cqw 0 #995a28,0 .72cqw .59cqw #6b3c2070;
  text-shadow:0 1px #fff4cd;
}
.red span {color:#a52616}
.token span::before { content:''; position:absolute; inset:6%; border:.25cqw solid currentColor; border-radius:50% }
.recent {z-index:1}
.recent span {outline:.5cqw solid #20776b}
.selected {z-index:2}
.selected span {
  outline:.52cqw solid #08776a; transform:translateY(-4%) scale(1.04);
  box-shadow:0 .62cqw 0 #773c19,0 0 1.5cqw .8cqw #fffa92;
}
@media (prefers-reduced-motion: reduce) { .token {transition:none} }
</style>
